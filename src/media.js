import './media.css'

export function initMediaPortal({
  supabase, root, getProfile, getVisiblePlayers, header, backButton, esc, showMessage
}) {
  let fixtures = []
  let assets = []
  let selectedFixtureId = ''
  let loading = false

  const isAdmin = () => getProfile()?.role === 'admin'
  const fixtureLabel = f => {
    const date = f.fixture_date ? new Date(f.fixture_date + 'T00:00:00').toLocaleDateString('en-SG', {
      day: 'numeric', month: 'short', year: 'numeric'
    }) : 'Date TBC'
    return date + ' · Gaulois Aerion Academy vs ' + f.opponent
  }

  async function loadFixtures() {
    const { data, error } = await supabase.from('fixtures')
      .select('id,age_group,opponent,fixture_date,home_away,home_score,away_score,competition,is_published')
      .eq('age_group', 'U12').order('fixture_date', { ascending: false })
    if (error) throw error
    const visibleNames = new Set((getVisiblePlayers?.() || []).map(p => p.age_group))
    fixtures = (data || []).filter(f => isAdmin() || visibleNames.has(f.age_group))
    if (selectedFixtureId && !fixtures.some(f => String(f.id) === String(selectedFixtureId))) {
      selectedFixtureId = ''
    }
    if (!selectedFixtureId && fixtures.length === 1) selectedFixtureId = String(fixtures[0].id)
  }

  async function loadAssets() {
    let query = supabase.from('media_assets')
      .select('id,fixture_id,player_id,title,description,mime_type,is_published,recorded_on,created_at,fixtures(opponent,fixture_date,age_group,home_score,away_score)')
      .order('created_at', { ascending: false })
    if (selectedFixtureId) query = query.eq('fixture_id', selectedFixtureId)
    const { data, error } = await query
    if (error) throw error
    assets = await Promise.all((data || []).map(async asset => {
      const { data: tokenData, error: tokenError } = await supabase.functions.invoke('u12-drive-media', {
        body: { action: 'image-token', asset_id: asset.id }
      })
      return { ...asset, imageUrl: tokenError || tokenData?.error ? null : tokenData?.image_url || null }
    }))
  }

  function matchOptions() {
    return fixtures.map(f => `<option value="${esc(f.id)}" ${String(f.id) === String(selectedFixtureId) ? 'selected' : ''}>${esc(fixtureLabel(f))}</option>`).join('')
  }

  function card(asset) {
    const admin = isAdmin()
    return `
      <article class="media-card">
        ${asset.imageUrl
          ? `<a class="media-image-link" href="${esc(asset.imageUrl)}" target="_blank" rel="noopener"><img src="${esc(asset.imageUrl)}" alt="${esc(asset.title)}" loading="lazy"></a>`
          : '<div class="media-image-placeholder">Photo preview unavailable</div>'}
        <div class="media-card-body">
          <div class="media-meta"><span>${esc(asset.recorded_on || '')}</span><span>${admin && !asset.is_published ? 'Hidden · awaiting review' : 'Match photo'}</span></div>
          <h3>${esc(asset.title)}</h3>
          ${asset.description ? `<p>${esc(asset.description)}</p>` : ''}
          ${admin ? `
            <div class="media-admin-actions">
              <button type="button" class="secondary-btn" data-media-action="toggle" data-id="${esc(asset.id)}">${asset.is_published ? 'Hide from parents' : 'Publish to parents'}</button>
              <button type="button" class="delete-btn" data-media-action="remove" data-id="${esc(asset.id)}">Remove from gallery</button>
            </div>` : ''}
        </div>
      </article>`
  }

  function markup() {
    const admin = isAdmin()
    const selected = fixtures.find(f => String(f.id) === String(selectedFixtureId))
    return `
      ${header()}
      <main class="container media-page">
        ${backButton()}
        <div class="page-heading">
          <div><h2>U12 Match Photos</h2><p class="muted">Browse match galleries linked to Gaulois fixtures.</p></div>
          <span class="media-count">${assets.length} photos</span>
        </div>
        ${admin ? `
          <section class="media-admin-panel">
            <strong>Connect a Google Drive match folder</strong>
            <p>Choose an existing U12 fixture, then paste its private Google Drive folder URL. The folder must be directly inside your configured U12 Matches folder. Newly synced photos stay hidden until you publish them.</p>
            <label for="media-match-select">Match</label>
            <select id="media-match-select"><option value="">Choose a U12 fixture</option>${matchOptions()}</select>
            <label for="media-drive-folder">Google Drive folder link</label>
            <input id="media-drive-folder" type="url" inputmode="url" placeholder="https://drive.google.com/drive/folders/…">
            <button type="button" class="primary-btn" data-media-action="sync">Sync photos</button>
          </section>` : ''}
        <section class="media-match-selector">
          <label for="media-browse-match">Browse match</label>
          <select id="media-browse-match">
            <option value="">All available U12 matches</option>
            ${matchOptions()}
          </select>
          ${selected ? `<p class="muted">${esc(fixtureLabel(selected))}</p>` : ''}
        </section>
        ${loading ? '<div class="empty-state">Loading match photos…</div>' : assets.length
          ? `<div class="media-grid">${assets.map(card).join('')}</div>`
          : `<div class="empty-state"><h3>No match photos yet</h3><p>${admin ? 'Connect a private Google Drive folder to a U12 fixture to start its gallery.' : 'Published photos for your linked U12 team will appear here once available.'}</p></div>`}
      </main>`
  }

  async function render() {
    loading = true
    root.innerHTML = markup()
    try {
      await loadFixtures()
      await loadAssets()
      loading = false
      root.innerHTML = markup()
    } catch (error) {
      loading = false
      root.innerHTML = `${header()}<main class="container">${backButton()}<div class="empty-state">Could not load match photos: ${esc(error.message)}</div></main>`
    }
  }

  root.addEventListener('change', async event => {
    if (event.target?.id === 'media-browse-match') {
      selectedFixtureId = event.target.value
      await render()
    } else if (event.target?.id === 'media-match-select') {
      const browse = root.querySelector('#media-browse-match')
      if (browse) {
        selectedFixtureId = event.target.value
        browse.value = selectedFixtureId
        await loadAssets().catch(error => showMessage(error.message))
        root.innerHTML = markup()
      }
    }
  })

  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-media-action]')
    if (!button) return
    const action = button.dataset.mediaAction
    try {
      if (action === 'sync') {
        if (!isAdmin()) throw new Error('Only administrators can connect match folders.')
        const fixtureId = root.querySelector('#media-match-select')?.value
        const folderUrl = root.querySelector('#media-drive-folder')?.value.trim()
        if (!fixtureId || !folderUrl) throw new Error('Choose a match and paste its Google Drive folder link.')
        button.disabled = true
        button.textContent = 'Syncing…'
        const { data, error } = await supabase.functions.invoke('u12-drive-media', {
          body: { action: 'sync', fixture_id: fixtureId, drive_folder_url: folderUrl }
        })
        if (error) throw error
        if (data?.error) throw new Error(data.error)
        selectedFixtureId = fixtureId
        showMessage(`Connected ${data.folder_name}. Scanned ${data.scanned} images; added ${data.added} hidden; already listed ${data.existing}.`)
        await render()
      } else if (action === 'toggle') {
        if (!isAdmin()) return
        const item = assets.find(a => a.id === button.dataset.id)
        if (!item) return
        const { error } = await supabase.from('media_assets')
          .update({ is_published: !item.is_published }).eq('id', item.id)
        if (error) throw error
        await render()
      } else if (action === 'remove') {
        if (!isAdmin()) return
        const item = assets.find(a => a.id === button.dataset.id)
        if (!item || !confirm(`Remove "${item.title}" from the portal gallery? The Google Drive original will remain untouched.`)) return
        const { error } = await supabase.from('media_assets').delete().eq('id', item.id)
        if (error) throw error
        await render()
      }
    } catch (error) {
      showMessage(error.message || 'Media action failed.')
      if (action === 'sync') await render()
    }
  })

  return {
    render,
    setFixture(id) { selectedFixtureId = String(id || '') }
  }
}
