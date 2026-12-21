// Gaulois Aerion Academy — SYL League Standings
// SYL competitions are kept separate from academy teams, players and fixtures.

export function initLeagueStandings({ supabase, canManage, esc, formatDate, showMessage }) {
  let competitions = [];
  let standings = [];
  let matches = [];
  let archivedRounds = [];
  let fixturePage = 0;
  let editingMatchId = '';
  const fixturePageSize = 5;
  let selectedId = '';
  let selectedAgeGroup = 'U8';
  const ageGroups = ['U8', 'U9', 'U10', 'U11', 'U12', 'U15'];
  let loadingError = '';

  const activeCompetition = () => competitions.find(c => String(c.id) === String(selectedId));
  const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const dateLabel = value => value ? formatDate(value) : 'Date not set';
  const displayTeamName = value => /^gaulois aerion$/i.test(String(value || '').trim())
    ? 'Gaulois Aerion Academy'
    : String(value ?? '');

  function parseCsvLine(line) {
    const values = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"' && quoted) { value += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) { values.push(value.trim()); value = ''; }
      else value += ch;
    }
    values.push(value.trim());
    return values;
  }

  function csvRows(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
    if (lines.length < 2) throw new Error('The CSV must contain a header row and at least one team row.');
    const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[\s_-]+/g, ''));
    const aliases = {
      team: ['team', 'teamname', 'club'],
      played: ['played', 'p'],
      won: ['won', 'w'],
      drawn: ['drawn', 'draw', 'd'],
      lost: ['lost', 'l'],
      goals_for: ['goalsfor', 'gf'],
      goals_against: ['goalsagainst', 'ga'],
      goal_difference: ['goaldifference', 'gd'],
      points: ['points', 'pts']
    };
    const index = {};
    Object.keys(aliases).forEach(key => {
      index[key] = headers.findIndex(h => aliases[key].includes(h));
    });
    if (index.team < 0) throw new Error('CSV needs a Team column.');
    ['played','won','drawn','lost','goals_for','goals_against','points'].forEach(key => {
      if (index[key] < 0) throw new Error('CSV is missing the ' + key.replace(/_/g, ' ') + ' column.');
    });
    return lines.slice(1).map((line, i) => {
      const cells = parseCsvLine(line);
      const get = key => index[key] < 0 ? null : cells[index[key]];
      const team_name = get('team');
      if (!team_name) throw new Error('Missing team name on CSV row ' + (i + 2) + '.');
      const row = { team_name };
      ['played','won','drawn','lost','goals_for','goals_against','points'].forEach(key => {
        const value = Number(get(key));
        if (!Number.isInteger(value) || value < 0) throw new Error('Invalid ' + key.replace(/_/g, ' ') + ' on CSV row ' + (i + 2) + '.');
        row[key] = value;
      });
      row.goal_difference = index.goal_difference >= 0 && get('goal_difference') !== ''
        ? Number(get('goal_difference'))
        : row.goals_for - row.goals_against;
      if (!Number.isInteger(row.goal_difference)) throw new Error('Invalid goal difference on CSV row ' + (i + 2) + '.');
      return row;
    });
  }

  async function load() {
    loadingError = '';
    const [competitionResult] = await Promise.all([
      supabase.from('syl_competitions').select('*').eq('is_active', true)
        .order('age_group').order('division').order('season', { ascending: false })
    ]);
    if (competitionResult.error) throw competitionResult.error;
    competitions = competitionResult.data || [];
    const ageCompetitions = competitions.filter(c => String(c.age_group).toUpperCase() === selectedAgeGroup);
    if (!selectedId || !ageCompetitions.some(c => String(c.id) === String(selectedId))) {
      selectedId = ageCompetitions[0] ? String(ageCompetitions[0].id) : '';
    }
    standings = [];
    matches = [];
    archivedRounds = [];
    const archiveResult = await supabase.from('syl_competition_rounds')
      .select('id, competition_id, round_label, round_order, archived_at, matches_snapshot, standings_snapshot, syl_competitions!inner(age_group, division, season)')
      .not('archived_at', 'is', null).order('round_order', { ascending: false });
    if (archiveResult.error) throw archiveResult.error;
    archivedRounds = archiveResult.data || [];
    if (!selectedId) return;
    const [standingResult, matchResult] = await Promise.all([
      supabase.from('syl_standings').select('*').eq('competition_id', selectedId),
      supabase.from('syl_matches').select('*').eq('competition_id', selectedId)
        .order('match_date', { ascending: false })
    ]);
    if (standingResult.error) throw standingResult.error;
    if (matchResult.error) throw matchResult.error;
    standings = standingResult.data || [];
    matches = matchResult.data || [];
  }

  function sortedStandings() {
    const ppgFor = row => {
      const played = num(row.played);
      return played > 0 ? num(row.points) / played : 0;
    };

    // Build tie groups using the first two ranking criteria:
    // PPG first, then actual points. H2H is considered only within
    // groups tied on both criteria.
    const tieKey = row => ppgFor(row).toFixed(10) + "|" + num(row.points);
    const tieGroups = new Map();
    standings.forEach(row => {
      const key = tieKey(row);
      if (!tieGroups.has(key)) tieGroups.set(key, []);
      tieGroups.get(key).push(row);
    });

    const h2hByRow = new Map();
    tieGroups.forEach(group => {
      const stats = new Map(group.map(row => [row, { points: 0, goalDifference: 0, played: 0 }]));
      if (group.length > 1) {
        const names = new Map(group.map(row => [String(row.team_name).trim().toLowerCase(), row]));
        matches.forEach(match => {
          if (match.home_score === null || match.home_score === undefined ||
              match.away_score === null || match.away_score === undefined) return;
          const home = names.get(String(match.home_team || '').trim().toLowerCase());
          const away = names.get(String(match.away_team || '').trim().toLowerCase());
          if (!home || !away || home === away) return;

          const homeScore = num(match.home_score);
          const awayScore = num(match.away_score);
          const homeStats = stats.get(home);
          const awayStats = stats.get(away);
          homeStats.played++;
          awayStats.played++;
          homeStats.goalDifference += homeScore - awayScore;
          awayStats.goalDifference += awayScore - homeScore;
          if (homeScore > awayScore) homeStats.points += 3;
          else if (awayScore > homeScore) awayStats.points += 3;
          else {
            homeStats.points++;
            awayStats.points++;
          }
        });
      }
      stats.forEach((value, row) => h2hByRow.set(row, value));
    });

    return [...standings].sort((a, b) => {
      // Primary: points per game. Secondary: actual points.
      const ppgDifference = ppgFor(b) - ppgFor(a);
      if (Math.abs(ppgDifference) > 1e-10) return ppgDifference;

      const pointsDifference = num(b.points) - num(a.points);
      if (pointsDifference) return pointsDifference;

      // Third: head-to-head mini-table, only when PPG and actual points tie.
      const ah = h2hByRow.get(a);
      const bh = h2hByRow.get(b);
      if (ah?.played || bh?.played) {
        const h2hDifference = bh.points - ah.points ||
          bh.goalDifference - ah.goalDifference;
        if (h2hDifference) return h2hDifference;
      }

      return num(b.goal_difference) - num(a.goal_difference) ||
        num(b.goals_for) - num(a.goals_for) ||
        String(a.team_name).localeCompare(String(b.team_name));
    });
  }

  function competitionOptions() {
    return competitions.filter(c => String(c.age_group).toUpperCase() === selectedAgeGroup).map(c =>
      '<option value="' + esc(c.id) + '" ' + (String(c.id) === String(selectedId) ? 'selected' : '') + '>' +
      esc(c.division + ' · ' + c.season) + '</option>'
    ).join('');
  }

  function ageGroupNavigation() {
    return '<nav class="ls-age-groups" aria-label="SYL age groups">' + ageGroups.map(group =>
      '<button type="button" class="ls-age-group ' + (group === selectedAgeGroup ? 'is-active' : '') + '" data-ls-age-group="' + group + '" aria-pressed="' + (group === selectedAgeGroup) + '">' + group + '</button>'
    ).join('') + '</nav>';
  }

  function createCompetitionForm() {
    if (!canManage()) return '';
    return '<details class="ls-admin-block ls-create-competition" ' + (competitions.some(c => String(c.age_group).toUpperCase() === selectedAgeGroup) ? '' : 'open') + '>' +
      '<summary>Create a competition from scratch</summary>' +
      '<p class="ls-help">Create a new SYL competition for this age group. You can then add fixtures and results or import a standings CSV.</p>' +
      '<form id="ls-competition-form" class="ls-form-grid">' +
      '<label>Age group<select name="age_group" required>' + ageGroups.map(group => '<option value="' + group + '" ' + (group === selectedAgeGroup ? 'selected' : '') + '>' + group + '</option>').join('') + '</select></label>' +
      '<label>Division<input name="division" required maxlength="80" placeholder="e.g. Division 1"></label>' +
      '<label>Season<input name="season" required maxlength="20" value="2026" placeholder="e.g. 2026"></label>' +
      '<label>Official source URL (optional)<input name="source_url" type="url" placeholder="https://"></label>' +
      '<button class="ls-primary ls-wide" type="submit">Create competition</button></form></details>';
  }

  function standingsTable() {
    const rows = sortedStandings();
    if (!rows.length) return '<div class="ls-empty"><strong>No standings entered yet</strong><span>Add teams below or enter match results to populate the table.</span></div>';
    return '<div class="ls-table-scroll"><table class="ls-table"><thead><tr>' +
      '<th>Pos</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th>' +
      (canManage() ? '<th>Team actions</th>' : '') +
      '</tr></thead><tbody>' + rows.map((r, i) => {
        const ga = /gaulois aerion/i.test(r.team_name);
        return '<tr class="' + (ga ? 'ls-gaulois-row' : '') + '">' +
          '<td class="ls-position">' + (i + 1) + '</td>' +
          '<td class="ls-team">' + esc(displayTeamName(r.team_name)) + (ga ? '<span class="ls-club-tag">GA</span>' : '') + '</td>' +
          '<td>' + num(r.played) + '</td><td>' + num(r.won) + '</td><td>' + num(r.drawn) + '</td><td>' + num(r.lost) + '</td>' +
          '<td>' + num(r.goals_for) + '</td><td>' + num(r.goals_against) + '</td><td>' + num(r.goal_difference) + '</td>' +
          '<td class="ls-points">' + num(r.points) + '</td>' +
          (canManage() ? '<td class="ls-team-actions"><button type="button" class="ls-fixture-page-btn" data-ls-rename-team="' + esc(r.team_name) + '">Rename</button><button type="button" class="ls-fixture-page-btn ls-team-remove" data-ls-remove-team="' + esc(r.team_name) + '">Remove</button></td>' : '') +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function teamManagementPanel() {
    if (!canManage() || !selectedId) return '';
    return '<details class="ls-admin-block ls-team-management" open><summary>Add or manage teams</summary>' +
      '<p class="ls-help">Add a team to this competition, rename an existing team, or remove a team that has no fixtures/results. Match statistics remain calculated automatically.</p>' +
      '<form id="ls-add-team-form" class="ls-form-grid">' +
      '<label>New team name<input name="team_name" required maxlength="120" placeholder="Enter team name"></label>' +
      '<button class="ls-primary" type="submit">Add team to table</button></form></details>';
  }

  function staffPanel() {
    if (!canManage()) return '';
    const c = activeCompetition();
    const editingMatch = editingMatchId
      ? matches.find(m => String(m.id) === String(editingMatchId))
      : null;
    return '<section class="ls-admin">' +
      '<div class="ls-admin-heading"><div><span class="ls-kicker">ADMIN TOOLS</span><h3>Manage SYL competitions</h3></div></div>' +
      createCompetitionForm() +
      (c ? teamManagementPanel() +
      '<p class="ls-help">Add each fixture and enter its score when the match is completed. The portal automatically calculates Played, Won, Drawn, Lost, Goals For, Goals Against, Goal Difference and Points from all completed results in this competition. Matches involving Gaulois Aerion Academy are also synchronised with Fixtures & Results.</p>' +
      '<details class="ls-admin-block" open><summary>' + (editingMatch ? 'Edit fixture or result' : 'Add a fixture or result') + '</summary>' +
      '<form id="ls-match-form" class="ls-form-grid">' +
      '<label>Date<input name="match_date" type="date" required value="' + esc(editingMatch?.match_date || '') + '"></label>' +
      '<label>Round / Matchday<input name="round_label" required maxlength="80" placeholder="e.g. Round 1" value="' + esc(editingMatch?.round_label || '') + '"></label>' +
      '<label>Home team<input name="home_team" required placeholder="Home team name" value="' + esc(editingMatch?.home_team || '') + '"></label>' +
      '<label>Away team<input name="away_team" required placeholder="Away team name" value="' + esc(editingMatch?.away_team || '') + '"></label>' +
      '<label>Home score<input name="home_score" type="number" min="0" placeholder="Leave blank if upcoming" value="' + (editingMatch?.home_score ?? '') + '"></label>' +
      '<label>Away score<input name="away_score" type="number" min="0" placeholder="Leave blank if upcoming" value="' + (editingMatch?.away_score ?? '') + '"></label>' +
      '<button class="ls-primary ls-wide" type="submit">' + (editingMatch ? 'Save changes' : 'Save fixture / result') + '</button>' +
      (editingMatch ? '<button class="ls-fixture-page-btn ls-wide" type="button" data-ls-cancel-match-edit>Cancel editing</button>' : '') +
      '</form></details>' +
      '<p class="ls-help">Points system: 3 for a win, 1 for a draw, 0 for a loss. Enter all results for the season to produce a complete and accurate table.</p>' :
      '<div class="ls-empty"><strong>No competition created for ' + selectedAgeGroup + ' yet</strong><span>Create one above to begin adding fixtures, results and standings.</span></div>') +
      '</section>';
  }

  function matchesPanel() {
    if (!matches.length) return '<section class="ls-matches"><h3>Fixtures & results</h3><div class="ls-empty ls-empty-compact">No fixtures or results have been added for this competition.</div></section>';
    const pageCount = Math.ceil(matches.length / fixturePageSize);
    fixturePage = Math.min(Math.max(fixturePage, 0), pageCount - 1);
    const start = fixturePage * fixturePageSize;
    const visibleMatches = matches.slice(start, start + fixturePageSize);
    const fixtureRows = visibleMatches.map(m => {
      const complete = m.home_score !== null && m.home_score !== undefined &&
        m.away_score !== null && m.away_score !== undefined;
      return '<article class="ls-match"><div class="ls-match-date">' + esc(dateLabel(m.match_date)) + (m.round_label ? ' · ' + esc(m.round_label) : '') + '</div>' +
        '<div class="ls-match-teams"><strong>' + esc(displayTeamName(m.home_team)) + '</strong><b>' +
        (complete ? num(m.home_score) + ' – ' + num(m.away_score) : 'vs') +
        '</b><strong>' + esc(displayTeamName(m.away_team)) + '</strong></div>' +
        '<span class="ls-match-status">' + (complete ? 'RESULT' : 'UPCOMING') + '</span>' +
        (m.academy_fixture_id ? '<span class="ls-match-status">ACADEMY FIXTURE LINKED</span>' : '') +
        (canManage() ? '<div class="ls-match-actions"><button type="button" class="ls-fixture-page-btn" data-ls-edit-match="' + esc(m.id) + '">Edit</button>' +
          '<button type="button" class="ls-fixture-page-btn" data-ls-delete-match="' + esc(m.id) + '">Delete</button></div>' : '') +
        '</article>';
    }).join('');
    const pagination = pageCount > 1
      ? '<nav class="ls-fixture-pagination" aria-label="Fixture pages">' +
        '<span class="ls-fixture-page-info">Showing ' + (start + 1) + '–' + Math.min(start + fixturePageSize, matches.length) + ' of ' + matches.length + '</span>' +
        '<div class="ls-fixture-page-actions">' +
        '<button type="button" class="ls-fixture-page-btn" data-ls-fixtures-page="' + (fixturePage - 1) + '"' + (fixturePage === 0 ? ' disabled' : '') + '>Previous</button>' +
        '<span class="ls-fixture-page-number">Page ' + (fixturePage + 1) + ' of ' + pageCount + '</span>' +
        '<button type="button" class="ls-fixture-page-btn" data-ls-fixtures-page="' + (fixturePage + 1) + '"' + (fixturePage >= pageCount - 1 ? ' disabled' : '') + '>Next</button>' +
        '</div></nav>'
      : '';
    return '<section class="ls-matches"><h3>Fixtures & results</h3>' + fixtureRows + pagination + '</section>';
  }


  function archivesPanel() {
    const rows = archivedRounds.filter(row => row.syl_competitions);
    if (!rows.length) return '<section class="ls-archives"><h3>Results Archive</h3><div class="ls-empty ls-empty-compact">No rounds archived yet. Saving the first fixture for a new round automatically archives the previous round and its league table.</div></section>';
    const years = [...new Set(rows.map(row => String(row.syl_competitions.season || 'Unknown')))].sort((a,b) => b.localeCompare(a, undefined, {numeric:true}));
    return '<section class="ls-archives"><h3>Results Archive</h3><p class="ls-help">Historical fixtures, results and full league-table snapshots, grouped by year, age group, team and round.</p>' +
      years.map(year => {
        const yr = rows.filter(r => String(r.syl_competitions.season || 'Unknown') === year);
        const ages = [...new Set(yr.map(r => String(r.syl_competitions.age_group || '')))].sort();
        return '<details class="ls-admin-block"><summary>' + esc(year) + '</summary>' + ages.map(age => {
          const ar = yr.filter(r => String(r.syl_competitions.age_group || '') === age);
          const teams = [...new Set(ar.flatMap(r => {
            const ms = Array.isArray(r.matches_snapshot) ? r.matches_snapshot : [];
            const ss = Array.isArray(r.standings_snapshot) ? r.standings_snapshot : [];
            return [...ms.flatMap(m => [m.home_team,m.away_team]), ...ss.map(t => t.team_name)].filter(Boolean);
          }))].sort();
          return '<details class="ls-admin-block"><summary>' + esc(age) + '</summary>' + teams.map(team => {
            const tr = ar.filter(r => (Array.isArray(r.matches_snapshot) && r.matches_snapshot.some(m => m.home_team === team || m.away_team === team)) ||
              (Array.isArray(r.standings_snapshot) && r.standings_snapshot.some(t => t.team_name === team)));
            return tr.length ? '<details class="ls-admin-block"><summary>' + esc(displayTeamName(team)) + '</summary>' + tr.sort((a,b)=>num(b.round_order)-num(a.round_order)).map(r => {
              const ms = (Array.isArray(r.matches_snapshot) ? r.matches_snapshot : []).filter(m => m.home_team === team || m.away_team === team);
              const ss = Array.isArray(r.standings_snapshot) ? r.standings_snapshot : [];
              return '<details class="ls-admin-block"><summary>' + esc(r.round_label) + ' · ' + esc(r.syl_competitions.division || '') + '</summary>' +
                (ms.length ? ms.map(m => '<article class="ls-match"><div class="ls-match-date">' + esc(dateLabel(m.match_date)) + '</div><div class="ls-match-teams"><strong>' + esc(displayTeamName(m.home_team)) + '</strong><b>' +
                  (m.home_score == null || m.away_score == null ? 'vs' : num(m.home_score) + ' – ' + num(m.away_score)) +
                  '</b><strong>' + esc(displayTeamName(m.away_team)) + '</strong></div></article>').join('') : '<p class="ls-help">No fixtures recorded for this team in this round.</p>') +
                '<h4>League table snapshot</h4><div class="ls-table-scroll"><table class="ls-table"><thead><tr><th>Pos</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead><tbody>' +
                ss.map((t,i) => '<tr><td>'+(i+1)+'</td><td>'+esc(displayTeamName(t.team_name))+'</td><td>'+num(t.played)+'</td><td>'+num(t.won)+'</td><td>'+num(t.drawn)+'</td><td>'+num(t.lost)+'</td><td>'+num(t.goals_for)+'</td><td>'+num(t.goals_against)+'</td><td>'+num(t.goal_difference)+'</td><td>'+num(t.points)+'</td></tr>').join('') +
                '</tbody></table></div></details>';
            }).join('') + '</details>' : '';
          }).join('') + '</details>';
        }).join('') + '</details>';
      }).join('') + '</section>';
  }

  function renderContent() {
    const c = activeCompetition();
    return '<main class="container ls-page">' +
      '<button class="back-btn" data-action="home">← Back to Home</button>' +
      '<header class="ls-hero"><div><span class="ls-kicker">GAULOIS AERION ACADEMY</span><h2>LEAGUE CENTRE</h2>' +
      '<p>Singapore Youth League · Competition tables and results</p></div><span class="ls-hero-icon">🏆</span></header>' +
      ageGroupNavigation() +
      (competitions.some(item => String(item.age_group).toUpperCase() === selectedAgeGroup) ? '<section class="ls-competition-picker"><label for="ls-competition">Select ' + selectedAgeGroup + ' competition</label>' +
        '<select id="ls-competition">' + competitionOptions() + '</select></section>' : '') +
      (c ? '<section class="ls-competition-title"><div><span class="ls-kicker">' + esc(c.season) + ' SEASON</span>' +
        '<h3>' + esc(c.age_group + ' ' + c.division) + '</h3><p>League table</p></div>' +
        '<div class="ls-competition-actions"><span class="ls-source-tag">SYL</span>' +
        (canManage() ? '<button type="button" class="ls-delete-competition" data-ls-delete-competition>Delete competition</button>' : '') +
        '</div></section>' +
        '<section class="ls-standings-card"><div class="ls-card-heading"><div><h3>Standings</h3><p>Ranked by points per game, then actual points, then head-to-head</p></div>' +
        '<span class="ls-team-count">' + standings.length + ' teams</span></div>' + standingsTable() +
        '<div class="ls-footnote">Gaulois Aerion Academy teams are highlighted. Teams are ranked by points per game, then actual points. Recorded head-to-head results apply only when both are level. PPG is not displayed. Last updated: ' +
        (standings.length ? esc(new Date(Math.max(...standings.map(r => new Date(r.updated_at || 0).getTime()).filter(Number.isFinite))).toLocaleDateString('en-SG')) : 'Not yet updated') +
        '</div></section>' + matchesPanel() +
        (c.source_url ? '<p class="ls-source-link">Source: <a href="' + esc(c.source_url) + '" target="_blank" rel="noopener">Official SYL competition page</a></p>' : '<p class="ls-source-link">Source: Staff-entered data. Official SYL source link has not been added.</p>') :
        '<div class="ls-empty"><strong>No competition configured for ' + selectedAgeGroup + '</strong><span>Administrators can create a competition from scratch. No teams or standings have been invented.</span></div>') +
      archivesPanel() + staffPanel() + '</main>';
  }

  async function render() {
    try {
      await load();
      return renderContent();
    } catch (error) {
      loadingError = error.message || 'Unable to load League Standings.';
      return '<main class="container ls-page"><button class="back-btn" data-action="home">← Back to Home</button>' +
        '<header class="ls-hero"><div><span class="ls-kicker">GAULOIS AERION ACADEMY</span><h2>LEAGUE CENTRE</h2></div></header>' +
        '<div class="ls-error"><strong>Standings could not be loaded.</strong><span>' + esc(loadingError) +
        '</span><small>Check that the League Standings SQL migration has been run and the Supabase permissions are in place.</small></div></main>';
    }
  }

  async function deleteCompetition() {
    if (!canManage() || !selectedId) return;
    const competition = activeCompetition();
    if (!competition) return;
    const label = competition.age_group + ' ' + competition.division + ' · ' + competition.season;
    const confirmed = window.confirm(
      'Delete ' + label + '?\\n\\nThis permanently deletes the competition, its standings and its SYL fixtures/results. Linked Gaulois fixtures remain in Fixtures & Results but are unlinked. This cannot be undone.'
    );
    if (!confirmed) return;
    const { error } = await supabase.from('syl_competitions').delete().eq('id', selectedId);
    if (error) return showMessage('Unable to delete competition: ' + error.message);
    selectedId = '';
    showMessage('Competition, standings and SYL fixtures/results have been deleted. Any linked Gaulois fixtures remain in Fixtures & Results.');
    await rootRefresh();
  }

  async function saveCompetition(event) {
    event.preventDefault();
    if (!canManage()) return;
    const data = new FormData(event.target);
    const age_group = String(data.get('age_group') || '').trim().toUpperCase();
    const division = String(data.get('division') || '').trim();
    const season = String(data.get('season') || '').trim();
    const source_url = String(data.get('source_url') || '').trim() || null;
    if (!age_group || !division || !season) return showMessage('Complete the age group, division and season.');
    const { data: created, error } = await supabase.from('syl_competitions').insert({ age_group, division, season, source_url, created_by: (await supabase.auth.getUser()).data.user?.id }).select('id').single();
    if (error) return showMessage('Unable to create competition: ' + error.message);
    selectedAgeGroup = age_group;
    selectedId = String(created.id);
    showMessage('Competition created.');
    rootRefresh();
  }

  async function addTeam(event) {
    event.preventDefault();
    if (!canManage() || !selectedId) return;
    const data = new FormData(event.target);
    const team_name = String(data.get('team_name') || '').trim();
    if (!team_name) return showMessage('Enter a team name.');
    if (standings.some(row => String(row.team_name).trim().toLowerCase() === team_name.toLowerCase())) {
      return showMessage('That team is already in this competition.');
    }
    const { error } = await supabase.from('syl_standings').insert({ competition_id: selectedId, team_name });
    if (error) return showMessage('Unable to add team: ' + error.message);
    showMessage(team_name + ' added to the league table.');
    await rootRefresh();
  }

  async function renameTeam(oldName) {
    if (!canManage() || !selectedId || !oldName) return;
    const nextName = window.prompt('Enter the new team name:', oldName);
    if (nextName === null) return;
    const newName = nextName.trim();
    if (!newName) return showMessage('Team name cannot be blank.');
    if (newName.toLowerCase() === oldName.trim().toLowerCase()) return;
    if (standings.some(row => String(row.team_name).trim().toLowerCase() === newName.toLowerCase())) {
      return showMessage('A team with that name already exists in this competition.');
    }

    const hasMatches = matches.some(match =>
      String(match.home_team || '').trim().toLowerCase() === oldName.trim().toLowerCase() ||
      String(match.away_team || '').trim().toLowerCase() === oldName.trim().toLowerCase()
    );

    if (hasMatches) {
      const homeUpdate = await supabase.from('syl_matches').update({ home_team: newName })
        .eq('competition_id', selectedId).eq('home_team', oldName);
      if (homeUpdate.error) return showMessage('Unable to rename team in home fixtures: ' + homeUpdate.error.message);
      const awayUpdate = await supabase.from('syl_matches').update({ away_team: newName })
        .eq('competition_id', selectedId).eq('away_team', oldName);
      if (awayUpdate.error) return showMessage('Unable to rename team in away fixtures: ' + awayUpdate.error.message);

      // Match-result triggers create/recalculate the new team row. Remove the old
      // row only after all fixture references have been changed successfully.
      const { error } = await supabase.from('syl_standings').delete()
        .eq('competition_id', selectedId).eq('team_name', oldName);
      if (error) return showMessage('Fixtures were renamed, but the old table entry could not be removed: ' + error.message);
    } else {
      const { error } = await supabase.from('syl_standings').update({ team_name: newName })
        .eq('competition_id', selectedId).eq('team_name', oldName);
      if (error) return showMessage('Unable to rename team: ' + error.message);
    }

    showMessage('Team renamed to ' + newName + '.');
    await rootRefresh();
  }

  async function removeTeam(teamName) {
    if (!canManage() || !selectedId || !teamName) return;
    const hasMatches = matches.some(match =>
      String(match.home_team || '').trim().toLowerCase() === teamName.trim().toLowerCase() ||
      String(match.away_team || '').trim().toLowerCase() === teamName.trim().toLowerCase()
    );
    if (hasMatches) {
      return showMessage('This team has fixtures or results. Delete or edit those fixtures/results first; the team has not been removed.');
    }
    if (!window.confirm('Remove ' + teamName + ' from this competition table? This does not delete any other teams or competitions.')) return;
    const { error } = await supabase.from('syl_standings').delete()
      .eq('competition_id', selectedId).eq('team_name', teamName);
    if (error) return showMessage('Unable to remove team: ' + error.message);
    showMessage(teamName + ' removed from the competition table.');
    await rootRefresh();
  }

  async function saveStanding(event) {
    event.preventDefault();
    if (!canManage() || !selectedId) return;
    const data = new FormData(event.target);
    const team_name = String(data.get('team_name') || '').trim();
    const payload = { competition_id: selectedId, team_name };
    ['played','won','drawn','lost','goals_for','goals_against','points'].forEach(k => payload[k] = Number(data.get(k)));
    payload.goal_difference = payload.goals_for - payload.goals_against;
    const { error } = await supabase.from('syl_standings').upsert(payload, { onConflict: 'competition_id,team_name' });
    if (error) return showMessage('Unable to save standing: ' + error.message);
    showMessage('Team standing saved.');
    rootRefresh();
  }

  async function importCsv(event) {
    event.preventDefault();
    if (!canManage() || !selectedId) return;
    const file = document.querySelector('#ls-csv-file')?.files?.[0];
    if (!file) return showMessage('Choose a CSV file first.');
    try {
      const rows = csvRows(await file.text()).map(row => ({ ...row, competition_id: selectedId }));
      const { error } = await supabase.from('syl_standings').upsert(rows, { onConflict: 'competition_id,team_name' });
      if (error) throw error;
      showMessage(rows.length + ' team standings imported.');
      rootRefresh();
    } catch (error) {
      showMessage('CSV import failed: ' + error.message);
    }
  }

  async function saveMatch(event) {
    event.preventDefault();
    if (!canManage() || !selectedId) return;
    const data = new FormData(event.target);
    const homeRaw = String(data.get('home_score') || '').trim();
    const awayRaw = String(data.get('away_score') || '').trim();
    if ((homeRaw === '') !== (awayRaw === '')) return showMessage('Enter both scores, or leave both blank for an upcoming fixture.');
    const payload = {
      competition_id: selectedId,
      match_date: data.get('match_date'),
      round_label: String(data.get('round_label') || '').trim(),
      home_team: String(data.get('home_team') || '').trim(),
      away_team: String(data.get('away_team') || '').trim(),
      home_score: homeRaw === '' ? null : Number(homeRaw),
      away_score: awayRaw === '' ? null : Number(awayRaw)
    };
    if (!payload.round_label) return showMessage('Enter a round or matchday label, e.g. Round 1.');
    if (!payload.home_team || !payload.away_team || payload.home_team.toLowerCase() === payload.away_team.toLowerCase()) {
      return showMessage('Enter two different team names.');
    }
    if (payload.home_score !== null && (!Number.isInteger(payload.home_score) || payload.home_score < 0 || !Number.isInteger(payload.away_score) || payload.away_score < 0)) {
      return showMessage('Scores must be whole numbers of zero or more.');
    }
    let result;
    if (editingMatchId) {
      result = await supabase.from('syl_matches').update(payload).eq('id', editingMatchId).select('id');
    } else {
      payload.created_by = (await supabase.auth.getUser()).data.user?.id;
      result = await supabase.from('syl_matches').insert(payload).select('id');
    }
    if (result.error) return showMessage('Unable to save fixture/result: ' + result.error.message);
    if (!result.data?.length) return showMessage('No fixture/result was changed. Check your Supabase permissions.');
    editingMatchId = '';
    fixturePage = 0;
    showMessage('Fixture/result saved. Linked Gaulois fixtures and league standings have been synchronised.');
    await rootRefresh();
  }

  async function rootRefresh() {
    const root = document.querySelector('#app');
    if (root) root.innerHTML = await render();
  }

  document.addEventListener('click', async event => {
    const fixturePageButton = event.target?.closest('[data-ls-fixtures-page]');
    if (fixturePageButton && !fixturePageButton.disabled) {
      fixturePage = Number(fixturePageButton.dataset.lsFixturesPage);
      await rootRefresh();
      return;
    }
    const editMatchButton = event.target?.closest('[data-ls-edit-match]');
    if (editMatchButton) {
      if (!canManage()) return;
      editingMatchId = editMatchButton.dataset.lsEditMatch;
      await rootRefresh();
      document.querySelector('#ls-match-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const cancelMatchButton = event.target?.closest('[data-ls-cancel-match-edit]');
    if (cancelMatchButton) {
      editingMatchId = '';
      await rootRefresh();
      return;
    }
    const deleteMatchButton = event.target?.closest('[data-ls-delete-match]');
    if (deleteMatchButton) {
      if (!canManage()) return;
      const match = matches.find(m => String(m.id) === String(deleteMatchButton.dataset.lsDeleteMatch));
      if (!match || !window.confirm('Delete this SYL fixture/result? A linked Gaulois fixture will remain in Fixtures & Results but will be unlinked from the league.')) return;
      const { error } = await supabase.from('syl_matches').delete().eq('id', match.id).select('id');
      if (error) return showMessage('Unable to delete fixture/result: ' + error.message);
      if (String(editingMatchId) === String(match.id)) editingMatchId = '';
      showMessage('League fixture/result deleted.');
      await rootRefresh();
      return;
    }
    const renameTeamButton = event.target?.closest('[data-ls-rename-team]');
    if (renameTeamButton) {
      await renameTeam(renameTeamButton.dataset.lsRenameTeam);
      return;
    }
    const removeTeamButton = event.target?.closest('[data-ls-remove-team]');
    if (removeTeamButton) {
      await removeTeam(removeTeamButton.dataset.lsRemoveTeam);
      return;
    }
    const deleteButton = event.target?.closest('[data-ls-delete-competition]');
    if (deleteButton) {
      await deleteCompetition();
      return;
    }
    const ageButton = event.target?.closest('[data-ls-age-group]');
    if (!ageButton) return;
    selectedAgeGroup = ageButton.dataset.lsAgeGroup;
    selectedId = '';
    fixturePage = 0;
    await rootRefresh();
  });

  document.addEventListener('change', async event => {
    if (event.target?.id === 'ls-competition') {
      selectedId = event.target.value;
      fixturePage = 0;
      await rootRefresh();
    }
  });

  document.addEventListener('submit', async event => {
    const id = event.target?.id;
    if (!['ls-competition-form','ls-standing-form','ls-csv-form','ls-match-form','ls-add-team-form'].includes(id)) return;
    event.preventDefault();
    try {
      if (id === 'ls-competition-form') await saveCompetition(event);
      else if (id === 'ls-add-team-form') await addTeam(event);
      else if (id === 'ls-standing-form') await saveStanding(event);
      else if (id === 'ls-csv-form') await importCsv(event);
      else if (id === 'ls-match-form') await saveMatch(event);
    } catch (error) {
      showMessage(error.message || 'Unable to save League Standings data.');
    }
  });

  return { render };
}
