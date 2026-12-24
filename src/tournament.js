// Gaulois Aerion Academy — Tournament Portal
// Loaded by src/main.js. Uses the existing Supabase client and portal helpers.

export function initTournamentPortal({ supabase, root, getTeams, getUser, getProfile, canManage, visiblePlayers, header, backButton, icon, esc, formatDate, showMessage }) {
  let tournaments = []
  let registrations = []
  let ageGroups = []
  let squadRows = []
  let paymentInvoices = []
  let itineraryRows = []
  let tournamentAnnouncements = []
  const ITINERARY_BUCKET = 'ga-tournament-itineraries'
  const MAX_ITINERARY_BYTES = 10 * 1024 * 1024

  const user = () => getUser()
  const isAdmin = () => getProfile()?.role === 'admin'
  const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date())
  const dateOffset = (value, offset) => {
    const d = new Date(`${value}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + offset)
    return d.toISOString().slice(0, 10)
  }
  const featureWindowOpen = (t, days) => Boolean(t.start_date && localToday() >= dateOffset(t.start_date, -days) && t.status !== 'completed')
  const featureUnlockDate = (t, days) => dateOffset(t.start_date, -days)

  const statusLabel = value => ({
    draft: 'Draft', published: 'Open for registration', closed: 'Registration closed',
    completed: 'Completed', available: 'Available', unavailable: 'Unavailable',
    pending: 'Pending', selected: 'Selected', reserve: 'Reserve',
    not_selected: 'Not selected', confirmed: 'Confirmed', declined: 'Declined'
  }[value] || value || '—')

  const badge = (value, extra = '') =>
    `<span class="tournament-badge ${esc(extra || value || '')}">${esc(statusLabel(value))}</span>`

  const field = (label, id, value = '', type = 'text', required = false) => `
    <label>${label}</label>
    <input id="${id}" type="${type}" value="${esc(value ?? '')}" ${required ? 'required' : ''}>
  `

  async function loadTournaments() {
    const { error: closeError } = await supabase.rpc('tournament_close_expired_registrations')
    if (closeError) throw closeError

    const { data, error } = await supabase.from('tournaments').select('*').order('start_date', { ascending: true })
    if (error) throw error
    tournaments = data || []
    const ids = tournaments.map(t => t.id)
    if (!ids.length) {
      ageGroups = []; registrations = []; squadRows = []; paymentInvoices = []; itineraryRows = []; tournamentAnnouncements = []
      return
    }
    const [groupsResult, registrationResult, squadResult, itineraryResult, announcementResult] = await Promise.all([
      supabase.from('tournament_age_groups').select('*').in('tournament_id', ids),
      supabase.from('tournament_registrations').select('*').in('tournament_id', ids),
      supabase.from('tournament_squad_players').select('*').in('tournament_id', ids),
      supabase.from('tournament_itineraries').select('*').in('tournament_id', ids),
      supabase.from('tournament_announcements').select('*').in('tournament_id', ids).order('created_at', { ascending: false })
    ])
    for (const result of [groupsResult, registrationResult, squadResult, itineraryResult, announcementResult]) if (result.error) throw result.error
    ageGroups = groupsResult.data || []
    registrations = registrationResult.data || []
    squadRows = squadResult.data || []
    itineraryRows = itineraryResult.data || []
    tournamentAnnouncements = announcementResult.data || []
    paymentInvoices = []
    if (isAdmin() || getProfile()?.role === 'parent') {
      const { data: invoiceData, error: invoiceError } = await supabase.from('payment_invoices').select('id,tournament_id,player_id,payment_status,amount,title').in('tournament_id', ids)
      if (invoiceError) throw invoiceError
      paymentInvoices = invoiceData || []
    }
  }

  function groupsFor(id) {
    return ageGroups.filter(g => String(g.tournament_id) === String(id)).map(g => g.age_group)
  }

  function myPlayersFor(tournament) {
    const allowed = groupsFor(tournament.id)
    return visiblePlayers().filter(p => allowed.includes(p.age_group))
  }

  function registrationFor(tournamentId, playerId) {
    return registrations.find(r => String(r.tournament_id) === String(tournamentId) && String(r.player_id) === String(playerId))
  }

  function paymentStatusFor(tournamentId, playerId) {
    const rows = paymentInvoices.filter(row => String(row.tournament_id) === String(tournamentId) && String(row.player_id) === String(playerId))
    if (!rows.length) return 'Not invoiced'
    const paidCount = rows.filter(row => row.payment_status === 'paid').length
    if (paidCount === rows.length) return 'Paid'
    if (paidCount > 0) return 'Part-paid'
    if (rows.some(row => row.payment_status === 'submitted')) return 'Awaiting review'
    return 'Unpaid'
  }

  function itineraryFor(tournamentId) { return itineraryRows.find(row => String(row.tournament_id) === String(tournamentId)) || null }
  function announcementsFor(tournamentId) { return tournamentAnnouncements.filter(row => String(row.tournament_id) === String(tournamentId)) }
  async function signedItineraryUrl(path) {
    if (!path) return null
    const { data, error } = await supabase.storage.from(ITINERARY_BUCKET).createSignedUrl(path, 300)
    if (error) { console.error('Tournament itinerary link could not be created:', error.message); return null }
    return data?.signedUrl || null
  }

  function tournamentCard(t) {
    const groups = groupsFor(t.id)
    const mine = canManage() ? registrations.filter(r => String(r.tournament_id) === String(t.id)) :
      registrations.filter(r => String(r.tournament_id) === String(t.id) && myPlayersFor(t).some(p => String(p.id) === String(r.player_id)))
    const selected = squadRows.filter(s => String(s.tournament_id) === String(t.id) && s.squad_role === 'selected').length
    return `
      <article class="tournament-card">
        <div class="tournament-card-top">
          ${badge(t.status)}
          <span class="muted">${groups.map(esc).join(' · ') || 'No age groups assigned'}</span>
        </div>
        <h3>${esc(t.name)}</h3>
        <p>${esc(t.description || 'Tournament details will be updated by the coaching team.')}</p>
        <div class="tournament-meta">
          <span>${icon('calendar', 15)} ${formatDate(t.start_date)}${t.end_date && t.end_date !== t.start_date ? ` – ${formatDate(t.end_date)}` : ''}</span>
          ${t.location ? `<span>${icon('pin', 15)} ${esc(t.location)}</span>` : ''}
          <span>${icon('users', 15)} ${mine.length} registration${mine.length === 1 ? '' : 's'}</span>
        </div>
        ${t.registration_deadline ? `<small class="muted">Registration deadline: ${formatDate(t.registration_deadline)}</small>` : ''}
        <button class="primary-btn tournament-open-btn" data-tournament-action="open" data-id="${t.id}">View tournament</button>
        ${canManage() ? `<div class="tournament-admin-line"><span>${selected} selected</span><div class="tournament-admin-actions"><button class="secondary-btn" data-tournament-action="edit" data-id="${t.id}">Edit</button><button class="delete-btn" data-tournament-action="delete" data-id="${t.id}">Delete tournament</button></div></div>` : ''}
      </article>`
  }

  function staffCreateForm() {
    const teams = (getTeams?.() || []).filter(team => team && team.is_active !== false).map(team => typeof team === 'string' ? team : team.name).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    return `
      <section class="tournament-panel">
        <h3>${icon('plus', 19)} Create tournament</h3>
        <form id="tournament-create-form" class="tournament-form">
          ${field('Tournament name', 't-name', '', 'text', true)}
          ${field('Location / venue', 't-location')}
          ${field('Start date (optional for drafts)', 't-start', '', 'date')}
          ${field('End date', 't-end', '', 'date')}
          ${field('Registration deadline', 't-deadline', '', 'date')}
          <label>Description / information</label>
          <textarea id="t-description" rows="3" placeholder="Tournament format, travel details, kit, meeting point..."></textarea>
          <fieldset class="tournament-age-options">
            <legend>Eligible age groups</legend>
            ${teams.map(team => `<label><input type="checkbox" name="t-age-group" value="${esc(team)}"> ${esc(team)}</label>`).join('') || '<small>No teams available.</small>'}
          </fieldset>
          <label>Initial status</label>
          <select id="t-status"><option value="draft">Save as draft</option><option value="published">Publish registration</option></select>
          <button class="primary-btn" type="submit">Create tournament</button>
        </form>
      </section>`
  }

  function staffRegistrationTable(t) {
    const rows = registrations.filter(r => String(r.tournament_id) === String(t.id))
    const playerMap = new Map(visiblePlayers().map(p => [String(p.id), p]))
    const squad = squadRows.filter(s => String(s.tournament_id) === String(t.id))
    return `
      <div class="tournament-table-wrap">
        <table class="tournament-table">
          <thead><tr><th>Player</th><th>Age group</th><th>Availability</th><th>Selection</th><th>Parent response</th>${isAdmin() ? '<th>Tournament invoice</th>' : ''}</tr></thead>
          <tbody>
            ${rows.map(r => {
              const p = playerMap.get(String(r.player_id))
              return `<tr>
                <td>${esc(p?.name || 'Player record unavailable')}</td>
                <td>${esc(p?.age_group || '—')}</td>
                <td>${badge(r.availability)}</td>
                <td>${badge(r.selection_status)}</td>
                <td>${badge(r.parent_confirmation)}</td>
                ${isAdmin() ? `<td>${esc(paymentStatusFor(t.id, r.player_id))}</td>` : ''}
              </tr>`
            }).join('') || `<tr><td colspan="${isAdmin() ? 6 : 5}">No registrations yet.</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="tournament-selection">
        <h4>Coach selection</h4>
        <p class="muted">Choose registered players as selected or reserve. Parents must still confirm a selected place.</p>
        ${rows.map(r => {
          const p = playerMap.get(String(r.player_id))
          if (!p) return ''
          const current = squad.find(s => String(s.player_id) === String(r.player_id))
          return `<div class="tournament-select-row">
            <span><strong>${esc(p.name)}</strong><small>${esc(p.age_group || '')} · ${esc(r.availability)}</small></span>
            <select class="tournament-role" data-player="${r.player_id}" data-tournament="${t.id}">
              <option value="">Not selected</option>
              <option value="selected" ${current?.squad_role === 'selected' ? 'selected' : ''}>Selected</option>
              <option value="reserve" ${current?.squad_role === 'reserve' ? 'selected' : ''}>Reserve</option>
            </select>
          </div>`
        }).join('')}
        <button class="primary-btn" data-tournament-action="save-squad" data-id="${t.id}">Save coach selection</button>
        <button class="secondary-btn" data-tournament-action="export-registrations" data-id="${t.id}">Export registrations CSV</button>
        <button class="secondary-btn" data-tournament-action="export-squad" data-id="${t.id}">Export final squad CSV</button>
      </div>`
  }

  function parentPlayerRows(t) {
    const players = myPlayersFor(t)
    return players.map(p => {
      const r = registrationFor(t.id, p.id)
      const deadlinePassed = t.registration_deadline && t.registration_deadline < localToday()
      const open = t.status === 'published' && !deadlinePassed
      return `<article class="tournament-player-card">
        <div><strong>${esc(p.name)}</strong><small>${esc(p.age_group || '')}</small>${getProfile()?.role === 'parent' && paymentStatusFor(t.id, p.id) !== 'Not invoiced' ? `<small>Tournament invoice: ${esc(paymentStatusFor(t.id, p.id))}</small>` : ''}</div>
        ${r ? `
          <div class="tournament-status-grid">
            <span>Availability ${badge(r.availability)}</span>
            <span>Selection ${badge(r.selection_status)}</span>
            <span>Parent response ${badge(r.parent_confirmation)}</span>
          </div>
          ${open ? `<label>Update availability
            <select class="tournament-availability" data-tournament="${t.id}" data-player="${p.id}">
              <option value="available" ${r.availability === 'available' ? 'selected' : ''}>Available</option>
              <option value="unavailable" ${r.availability === 'unavailable' ? 'selected' : ''}>Unavailable</option>
            </select></label>
            <button class="small-save-btn" data-tournament-action="availability" data-id="${t.id}" data-player="${p.id}">Save availability</button>` : ''}
          ${r.selection_status === 'selected' && r.parent_confirmation === 'pending' ? `
            <div class="tournament-confirm-actions">
              <button class="primary-btn" data-tournament-action="respond" data-id="${t.id}" data-player="${p.id}" data-response="confirmed">Confirm place</button>
              <button class="delete-btn" data-tournament-action="respond" data-id="${t.id}" data-player="${p.id}" data-response="declined">Decline</button>
            </div>` : ''}
        ` : open ? `
          <button class="primary-btn" data-tournament-action="register" data-id="${t.id}" data-player="${p.id}">Register interest</button>
        ` : '<small class="muted">Registration is not open.</small>'}
      </article>`
    }).join('') || '<p class="muted">No linked children in the eligible age groups.</p>'
  }
  function finalConfirmedSquadPanel(t) {
    const playerMap = new Map(visiblePlayers().map(p => [String(p.id), p]))
    const confirmed = squadRows.filter(row => {
      if (String(row.tournament_id) !== String(t.id) || row.squad_role !== 'selected') return false
      return registrationFor(t.id, row.player_id)?.parent_confirmation === 'confirmed'
    })

    return `
      <section class="tournament-panel">
        <h3>Final confirmed squad</h3>
        <p class="muted">Players shown here have been selected by the coaches and confirmed by their parents.</p>
        <div class="tournament-final-squad">
          ${confirmed.map(row => {
            const player = playerMap.get(String(row.player_id))
            return player ? `
              <div class="tournament-final-player">
                <strong>${esc(player.name)}</strong>
                <small>${esc(player.age_group || '')}</small>
              </div>` : ''
          }).join('') || '<p class="muted">No players have confirmed their places yet.</p>'}
        </div>
      </section>`
  }

  function tournamentResourcesHtml(t, itinerary, itineraryUrl, announcements, canUploadItinerary, canPostAnnouncements) {
    let html = '<section class="tournament-panel"><h3>Tournament itinerary</h3>'
    if (itinerary) {
      html += '<p><strong>' + esc(itinerary.file_name || 'Tournament itinerary') + '</strong></p>'
      html += itineraryUrl ? '<a class="secondary-btn" href="' + esc(itineraryUrl) + '" target="_blank" rel="noopener">View itinerary PDF</a>' : '<p class="muted">The itinerary link could not be loaded.</p>'
      html += '<small class="muted">Last updated ' + formatDate((itinerary.updated_at || itinerary.created_at || '').slice(0, 10)) + '</small>'
    } else { html += '<p class="muted">The itinerary has not been uploaded yet.</p>' }
    if (canUploadItinerary) {
      html += '<form id="tournament-itinerary-form" data-tournament-id="' + t.id + '" class="tournament-content-form"><label for="tournament-itinerary-file">Upload itinerary PDF (maximum 10 MB)</label><input id="tournament-itinerary-file" name="itinerary_file" type="file" accept="application/pdf,.pdf" required><button class="primary-btn" type="submit">' + (itinerary ? 'Replace itinerary' : 'Upload itinerary') + '</button></form>'
    } else if (canManage() && t.status !== 'completed') {
      html += '<p class="muted">Itinerary upload unlocks on ' + formatDate(featureUnlockDate(t, 14)) + ' (14 days before the tournament).</p>'
    }
    html += '</section><section class="tournament-panel"><h3>Tournament announcements</h3>'
    if (announcements.length) {
      html += announcements.map(item => '<article class="tournament-announcement"><strong>' + esc(item.title) + '</strong><small>' + formatDate((item.created_at || '').slice(0, 10)) + '</small><p>' + esc(item.message).replace(/\n/g, '<br>') + '</p></article>').join('')
    } else { html += '<p class="muted">There are no tournament announcements yet.</p>' }
    if (canPostAnnouncements) {
      html += '<form id="tournament-announcement-form" data-tournament-id="' + t.id + '" class="tournament-content-form"><label for="tournament-announcement-title">Announcement title</label><input id="tournament-announcement-title" name="title" maxlength="150" required placeholder="e.g. Travel arrangements"><label for="tournament-announcement-message">Message</label><textarea id="tournament-announcement-message" name="message" rows="4" maxlength="3000" required placeholder="Write an update for parents and players"></textarea><button class="primary-btn" type="submit">Post tournament announcement</button></form>'
    } else if (canManage() && t.status !== 'completed') {
      html += '<p class="muted">Tournament announcements unlock on ' + formatDate(featureUnlockDate(t, 21)) + ' (21 days before the tournament).</p>'
    }
    return html + '</section>'
  }
  async function detailPage(t) {
    const itinerary = itineraryFor(t.id)
    const itineraryUrl = itinerary ? await signedItineraryUrl(itinerary.file_path) : null
    const announcements = announcementsFor(t.id)
    const canUploadItinerary = canManage() && featureWindowOpen(t, 14)
    const canPostAnnouncements = canManage() && featureWindowOpen(t, 21)
    return `
      ${header()}
      <main class="container">
        <button class="secondary-btn" data-tournament-action="back">← Back to tournaments</button>
        <section class="tournament-detail-header">
          ${badge(t.status)}
          <h2>${esc(t.name)}</h2>
          <p>${esc(t.description || 'Tournament details will be updated by the coaching team.')}</p>
          <div class="tournament-meta">
            <span>${icon('calendar', 15)} ${formatDate(t.start_date)}${t.end_date && t.end_date !== t.start_date ? ` – ${formatDate(t.end_date)}` : ''}</span>
            ${t.location ? `<span>${icon('pin', 15)} ${esc(t.location)}</span>` : ''}
          </div>
          ${t.registration_deadline ? `<p><strong>Registration deadline:</strong> ${formatDate(t.registration_deadline)}</p>` : ''}
          <p><strong>Eligible age groups:</strong> ${groupsFor(t.id).map(esc).join(' · ')}</p>
        </section>
        ${canManage() ? `
          <section class="tournament-panel">
            <h3>Registrations and squad management</h3>
            ${staffRegistrationTable(t)}
          </section>
          ${finalConfirmedSquadPanel(t)}
        ` : `
          <section class="tournament-panel">
            <h3>Player registration</h3>
            <p class="muted">Register your eligible child’s interest below. Coaches will review registrations and confirm the final squad.</p>
            <div class="tournament-player-list">${parentPlayerRows(t)}</div>
          </section>
        `}
        ${tournamentResourcesHtml(t, itinerary, itineraryUrl, announcements, canUploadItinerary, canPostAnnouncements)}
      </main>`
  }

  function listPage() {
    const shown = canManage()
      ? tournaments
      : tournaments.filter(t => t.status === 'published' || t.status === 'closed' || t.status === 'completed')

    return `
      ${header()}
      <main class="container">
        ${backButton()}
        <div class="page-heading">
          <h2>Tournaments</h2>
          <p class="muted">Tournament registration, coach selection and parent confirmations.</p>
        </div>
        ${canManage() ? staffCreateForm() : ''}
        <section class="tournament-list">
          ${shown.length ? shown.map(tournamentCard).join('') : '<div class="empty-state">No tournaments are currently available.</div>'}
        </section>
      </main>`
  }

  async function renderTournamentPage() {
    await loadTournaments()
    const id = sessionStorage.getItem('ga-tournament-open')
    const t = id ? tournaments.find(x => String(x.id) === String(id)) : null
    root.innerHTML = t ? await detailPage(t) : listPage()
  }

  function csvDownload(filename, rows) {
    const csv = rows.map(row =>
      row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')
    ).join('\r\n')

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  async function saveCoachSquad(tournamentId) {
    if (!canManage()) return

    const selects = [...root.querySelectorAll(
      `.tournament-role[data-tournament="${tournamentId}"]`
    )]
    const chosen = selects.filter(s => s.value)

    const { error: delError } = await supabase
      .from('tournament_squad_players')
      .delete()
      .eq('tournament_id', tournamentId)

    if (delError) throw delError

    const rows = chosen.map((s, index) => ({
      tournament_id: tournamentId,
      player_id: s.dataset.player,
      squad_role: s.value,
      selection_order: index + 1,
      selected_by: user().id
    }))

    if (rows.length) {
      const { error } = await supabase
        .from('tournament_squad_players')
        .insert(rows)

      if (error) throw error
    }

    const allRegs = registrations.filter(
      r => String(r.tournament_id) === String(tournamentId)
    )

    for (const r of allRegs) {
      const selectedRow = rows.find(
        x => String(x.player_id) === String(r.player_id)
      )

      const selection_status = selectedRow?.squad_role || 'not_selected'
      const parent_confirmation = 'pending'

      const { error } = await supabase
        .from('tournament_registrations')
        .update({ selection_status, parent_confirmation })
        .eq('id', r.id)

      if (error) throw error
    }

    await renderTournamentPage()
    showMessage('Tournament selection saved. Selected parents can now confirm or decline in their portal.')
  }

  async function uploadItinerary(form) {
    if (!canManage()) throw new Error('Only staff can upload tournament itineraries.')
    const tournamentId = form.dataset.tournamentId
    const tournament = tournaments.find(row => String(row.id) === String(tournamentId))
    if (!tournament || !featureWindowOpen(tournament, 14)) throw new Error('Itinerary uploads open 14 days before the tournament.')
    const file = form.querySelector('input[type="file"]')?.files?.[0]
    if (!file || file.type !== 'application/pdf' || file.size > MAX_ITINERARY_BYTES) throw new Error('Please select a PDF itinerary no larger than 10 MB.')
    const previous = itineraryFor(tournamentId)
    const path = tournamentId + '/' + crypto.randomUUID() + '.pdf'
    const { error: uploadError } = await supabase.storage.from(ITINERARY_BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: false })
    if (uploadError) throw new Error('The itinerary could not be uploaded: ' + uploadError.message)
    const { error: saveError } = await supabase.from('tournament_itineraries').upsert({ tournament_id: tournamentId, file_path: path, file_name: file.name, uploaded_by: user().id, updated_at: new Date().toISOString() }, { onConflict: 'tournament_id' })
    if (saveError) { await supabase.storage.from(ITINERARY_BUCKET).remove([path]); throw saveError }
    if (previous?.file_path) {
      const { error: cleanupError } = await supabase.storage.from(ITINERARY_BUCKET).remove([previous.file_path])
      if (cleanupError) console.warn('Previous itinerary could not be removed:', cleanupError.message)
    }
    showMessage('Tournament itinerary uploaded.')
    await renderTournamentPage()
  }

  async function postAnnouncement(form) {
    if (!canManage()) throw new Error('Only staff can post tournament announcements.')
    const tournamentId = form.dataset.tournamentId
    const tournament = tournaments.find(row => String(row.id) === String(tournamentId))
    if (!tournament || !featureWindowOpen(tournament, 21)) throw new Error('Tournament announcements open 21 days before the tournament.')
    const title = form.querySelector('[name="title"]')?.value.trim()
    const message = form.querySelector('[name="message"]')?.value.trim()
    if (!title || !message) throw new Error('Enter an announcement title and message.')
    const { error } = await supabase.from('tournament_announcements').insert({ tournament_id: tournamentId, title, message, created_by: user().id })
    if (error) throw error
    showMessage('Tournament announcement posted.')
    await renderTournamentPage()
  }

  async function handleClick(event) {
    const el = event.target.closest('[data-tournament-action]')
    if (!el) return

    const action = el.dataset.tournamentAction
    const id = el.dataset.id
    const playerId = el.dataset.player

    try {
      if (action === 'back') {
        sessionStorage.removeItem('ga-tournament-open')
        await renderTournamentPage()

      } else if (action === 'open') {
        sessionStorage.setItem('ga-tournament-open', id)
        await renderTournamentPage()

      } else if (action === 'delete') {
        const tournament = tournaments.find(row => String(row.id) === String(id))
        if (!tournament || !canManage()) return
        const confirmed = confirm(
          `Delete "${tournament.name}"? This permanently removes its registrations, squad selections, eligible age groups, itinerary record and announcements. This cannot be undone.`
        )
        if (!confirmed) return

        const itinerary = itineraryFor(id)
        const { error } = await supabase
          .from('tournaments')
          .delete()
          .eq('id', id)

        if (error) throw error

        if (itinerary?.file_path) {
          const { error: storageError } = await supabase.storage
            .from(ITINERARY_BUCKET)
            .remove([itinerary.file_path])
          if (storageError) {
            console.warn('Tournament deleted, but its itinerary PDF could not be removed:', storageError.message)
            showMessage('Tournament deleted. Its old itinerary PDF could not be cleaned up.')
          } else {
            showMessage('Tournament deleted.')
          }
        } else {
          showMessage('Tournament deleted.')
        }

        sessionStorage.removeItem('ga-tournament-open')
        await renderTournamentPage()

      } else if (action === 'edit') {
        const t = tournaments.find(x => String(x.id) === String(id))
        if (!t || !canManage()) return

        const name = prompt('Tournament name:', t.name)
        if (name === null) return

        const location = prompt('Location:', t.location || '')
        if (location === null) return

        const description = prompt('Description:', t.description || '')
        if (description === null) return

        const start_date = prompt('Start date (YYYY-MM-DD):', t.start_date || '')
        if (start_date === null) return

        const end_date = prompt('End date (YYYY-MM-DD, optional):', t.end_date || '')
        if (end_date === null) return

        const registration_deadline = prompt(
          'Registration deadline (YYYY-MM-DD, optional):',
          t.registration_deadline || ''
        )
        if (registration_deadline === null) return

        const status = prompt(
          'Status (draft, published, closed, completed):',
          t.status
        )
        if (status === null) return

        const groupInput = prompt(
          'Eligible age groups, separated by commas:',
          groupsFor(t.id).join(', ')
        )
        if (groupInput === null) return

        if (!['draft', 'published', 'closed', 'completed'].includes(status)) {
          return showMessage('Invalid tournament status.')
        }

        if (!start_date.trim() ||
          (end_date.trim() && end_date.trim() < start_date.trim())) {
          return showMessage('Please check the tournament dates.')
        }

        const newGroups = [...new Set(
          groupInput.split(',').map(x => x.trim()).filter(Boolean)
        )]

        if (!newGroups.length) {
          return showMessage('A tournament must have at least one age group.')
        }

        const { error } = await supabase
          .from('tournaments')
          .update({
            name: name.trim(),
            location: location.trim() || null,
            description: description.trim() || null,
            start_date: start_date.trim(),
            end_date: end_date.trim() || null,
            registration_deadline: registration_deadline.trim() || null,
            status
          })
          .eq('id', id)

        if (error) throw error

        const { error: deleteGroupsError } = await supabase
          .from('tournament_age_groups')
          .delete()
          .eq('tournament_id', id)

        if (deleteGroupsError) throw deleteGroupsError

        const { error: insertGroupsError } = await supabase
          .from('tournament_age_groups')
          .insert(newGroups.map(age_group => ({
            tournament_id: id,
            age_group
          })))

        if (insertGroupsError) throw insertGroupsError

        await renderTournamentPage()

      } else if (action === 'register') {
        const { error } = await supabase.rpc(
          'tournament_register_player',
          { p_tournament_id: id, p_player_id: playerId }
        )

        if (error) throw error

        await renderTournamentPage()
        showMessage('Your child’s interest has been registered.')

      } else if (action === 'availability') {
        const select = root.querySelector(
          `.tournament-availability[data-tournament="${id}"][data-player="${playerId}"]`
        )

        const { error } = await supabase.rpc(
          'tournament_update_availability',
          {
            p_tournament_id: id,
            p_player_id: playerId,
            p_availability: select.value
          }
        )

        if (error) throw error

        await renderTournamentPage()
        showMessage('Availability updated.')

      } else if (action === 'respond') {
        const response = el.dataset.response

        const { error } = await supabase.rpc(
          'tournament_respond_invitation',
          {
            p_tournament_id: id,
            p_player_id: playerId,
            p_response: response
          }
        )

        if (error) throw error

        await renderTournamentPage()
        showMessage(
          response === 'confirmed'
            ? 'Your place is confirmed.'
            : 'You have declined the invitation.'
        )

      } else if (action === 'save-squad') {
        await saveCoachSquad(id)

      } else if (
        action === 'export-registrations' ||
        action === 'export-squad'
      ) {
        const t = tournaments.find(x => String(x.id) === String(id))
        const playerMap = new Map(
          visiblePlayers().map(p => [String(p.id), p])
        )

        if (action === 'export-registrations') {
          const rows = registrations.filter(
            r => String(r.tournament_id) === String(id)
          )

          csvDownload(`${t.name}-registrations.csv`, [
            ['Player', 'Age Group', 'Availability', 'Selection', 'Parent Confirmation'],
            ...rows.map(r => {
              const p = playerMap.get(String(r.player_id))
              return [
                p?.name,
                p?.age_group,
                r.availability,
                r.selection_status,
                r.parent_confirmation
              ]
            })
          ])

        } else {
          const rows = squadRows.filter(r => {
            if (String(r.tournament_id) !== String(id) || r.squad_role !== 'selected') return false
            return registrationFor(id, r.player_id)?.parent_confirmation === 'confirmed'
          })

          csvDownload(`${t.name}-final-confirmed-squad.csv`, [
            ['Player', 'Age Group', 'Squad Role', 'Parent Confirmation'],
            ...rows.map(r => {
              const p = playerMap.get(String(r.player_id))
              const reg = registrationFor(id, r.player_id)

              return [
                p?.name,
                p?.age_group,
                r.squad_role,
                reg?.parent_confirmation
              ]
            })
          ])
        }
      }

    } catch (error) {
      console.error(error)
      showMessage(error.message || 'Tournament action failed.')
    }
  }
    async function handleSubmit(event) {
    const form = event.target
    if (!['tournament-create-form', 'tournament-itinerary-form', 'tournament-announcement-form'].includes(form.id)) return
    event.preventDefault()
    if (!canManage()) return
    if (form.id === 'tournament-itinerary-form') { await uploadItinerary(form); return }
    if (form.id === 'tournament-announcement-form') { await postAnnouncement(form); return }
    const groups = [...form.querySelectorAll(
      'input[name="t-age-group"]:checked'
    )].map(x => x.value)

    if (!groups.length) {
      return showMessage('Select at least one eligible age group.')
    }

    const payload = {
      name: form.querySelector('#t-name').value.trim(),
      location: form.querySelector('#t-location').value.trim() || null,
      start_date: form.querySelector('#t-start').value || null,
      end_date: form.querySelector('#t-end').value || null,
      registration_deadline: form.querySelector('#t-deadline').value || null,
      description: form.querySelector('#t-description').value.trim() || null,
      status: form.querySelector('#t-status').value,
      created_by: user().id
    }

    if (!payload.name) return showMessage('Enter a tournament name.')

    if (payload.status !== 'draft' && !payload.start_date) return showMessage('Enter a start date before publishing registration.')

    if (payload.start_date && payload.end_date && payload.end_date < payload.start_date) {
      return showMessage('End date cannot be before start date.')
    }

    if (
      payload.registration_deadline &&
      payload.start_date && payload.registration_deadline > payload.start_date
    ) {
      return showMessage(
        'Registration deadline should be on or before the tournament start date.'
      )
    }

    try {
      const { data, error } = await supabase
        .from('tournaments')
        .insert(payload)
        .select('id')
        .single()

      if (error) throw error

      const groupRows = groups.map(age_group => ({
        tournament_id: data.id,
        age_group
      }))

      const { error: groupError } = await supabase
        .from('tournament_age_groups')
        .insert(groupRows)

      if (groupError) throw groupError

      await renderTournamentPage()
      showMessage('Tournament created.')
    } catch (error) {
      showMessage(error.message || 'Unable to create tournament.')
    }
  }

  root.addEventListener('click', handleClick)
  // Capture submit events at the app root so the form still works when the
  // tournament page is re-rendered into #app.
  root.addEventListener('submit', async event => {
    const form = event.target
    if (!form || !['tournament-create-form', 'tournament-itinerary-form', 'tournament-announcement-form'].includes(form.id)) return
    event.preventDefault()
    const submitButton = form.querySelector('button[type="submit"]')
    const originalLabel = submitButton?.textContent
    if (submitButton) {
      submitButton.disabled = true
      submitButton.textContent = 'Please wait…'
    }
    try {
      await handleSubmit(event)
    } catch (error) {
      console.error('Tournament form submission failed:', error)
      showMessage(error?.message || 'Tournament form could not be submitted.')
    } finally {
      if (submitButton?.isConnected) {
        submitButton.disabled = false
        submitButton.textContent = originalLabel || 'Submit'
      }
    }
  }, true)

  return { renderTournamentPage }
}