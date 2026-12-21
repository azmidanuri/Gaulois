import './media.css'

export function initMediaPortal({
  supabase, root, getProfile, header, backButton, esc, showMessage
}) {
  let assets = []
  let loading = false
  let filter = 'all'

  const categoryLabel = value => ({
    training: 'Training', match: 'Matches', tournament: 'Tournaments',
    team: 'Team photos', player: 'Player photos'
  })[value] || 'Academy media'

  async function load() {
    loading = true
    const { data, error } = await supabase
      .from('media_assets')
      .select('id,title,description,category,storage_path,recorded_on,is_published,created_at,teams(name),players(name)')
      .order('recorded_on', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (error) throw error

    const rows = data || []
    assets = await Promise.all(rows.map(async asset => {
      const { data: signed, error: signedError } = await supabase.storage
        .from('ga-academy-media').createSignedUrl(asset.storage_path, 300)
      return { ...asset, imageUrl: signedError ? null : signed?.signedUrl || null }
    }))
    loading = false
  }

  function renderCard(asset) {
    const admin = getProfile()?.role === 'admin'
    return `
      <article class="media-card">
        ${asset.imageUrl
          ? `<a class="media-image-link" href="${esc(asset.imageUrl)}" target="_blank" rel="noopener"><img src="${esc(asset.imageUrl)}" alt="${esc(asset.title)}" loading="lazy"></a>`
          : '<div class="media-image-placeholder">Preview unavailable</div>'}
        <div class="media-card-body">
          <div class="media-meta"><span>${esc(categoryLabel(asset.category))}</span><span>${esc(asset.recorded_on || '')}</span></div>
          <h3>${esc(asset.title)}</h3>
          ${asset.players?.name ? `<p>Player: ${esc(asset.players.name)}</p>` : ''}
          ${asset.description ? `<p>${esc(asset.description)}</p>` : ''}
          ${admin ? `
            <div class="media-admin-actions">
              <button type="button" class="secondary-btn" data-media-action="toggle" data-id="${esc(asset.id)}">${asset.is_published ? 'Hide from parents' : 'Publish to parents'}</button>
              <button type="button" class="delete-btn" data-media-action="delete" data-id="${esc(asset.id)}">Remove</button>
            </div>
          ` : ''}
        </div>
      </article>
    `
  }

  function markup() {
    const admin = getProfile()?.role === 'admin'
    const list = assets.filter(asset => filter === 'all' || asset.category === filter)
    return `
      ${header()}
      <main class="container media-page">
        ${backButton()}
        <div class="page-heading">
          <div><h2>Media Gallery</h2><p class="muted">Gaulois Aerion Academy · U12 pilot</p></div>
          <span class="media-count">${assets.length} photos</span>
        </div>
        ${admin ? `
          <section class="media-admin-panel">
            <div><strong>U12 Drive import</strong><p>Import new photos from the private Google Drive pilot folder.</p></div>
            <button type="button" class="primary-btn" data-media-action="import">Import / refresh Drive photos</button>
          </section>
        ` : ''}
        <nav class="media-filters" aria-label="Filter media">
          ${[['all','All'],['training','Training'],['match','Matches'],['tournament','Tournaments'],['team','Team'],['player','Player']].map(([key,label]) =>
            `<button type="button" data-media-filter="${key}" class="${filter === key ? 'active' : ''}">${label}</button>`
          ).join('')}
        </nav>
        ${loading ? '<div class="empty-state">Loading academy media…</div>' : list.length
          ? `<div class="media-grid">${list.map(renderCard).join('')}</div>`
          : `<div class="empty-state"><h3>No photos available</h3><p>${admin ? 'Import photos from the U12 Google Drive folder to begin.' : 'Published photos for your linked U12 player or team will appear here.'}</p></div>`}
      </main>
    `
  }

  async function render() {
    root.innerHTML = markup()
    try {
      await load()
      root.innerHTML = markup()
    } catch (error) {
      loading = false
      root.innerHTML = `${header()}<main class="container">${backButton()}<div class="empty-state">Could not load the media gallery: ${esc(error.message)}</div></main>`
    }
  }

  root.addEventListener('click', async event => {
    const filterButton = event.target.closest('[data-media-filter]')
    if (filterButton) {
      filter = filterButton.dataset.mediaFilter
      root.innerHTML = markup()
      return
    }
    const button = event.target.closest('[data-media-action]')
    if (!button) return
    const action = button.dataset.mediaAction
    try {
      if (action === 'import') {
        if (getProfile()?.role !== 'admin') throw new Error('Only administrators can import media.')
        button.disabled = true
        button.textContent = 'Importing…'
        const { data, error } = await supabase.functions.invoke('u12-drive-media-import', { body: {} })
        if (error) throw error
        if (data?.error) throw new Error(data.error)
        showMessage(`Drive import complete. Imported: ${data.imported}; already present: ${data.skipped}; scanned: ${data.scanned}.${data.errors?.length ? ' Some files could not be imported: ' + data.errors.slice(0, 3).join('; ') : ''}`)
        await render()
      } else if (action === 'toggle') {
        if (getProfile()?.role !== 'admin') return
        const item = assets.find(asset => asset.id === button.dataset.id)
        if (!item) return
        const { error } = await supabase.from('media_assets')
          .update({ is_published: !item.is_published }).eq('id', item.id)
        if (error) throw error
        await render()
      } else if (action === 'delete') {
        if (getProfile()?.role !== 'admin') return
        const item = assets.find(asset => asset.id === button.dataset.id)
        if (!item || !confirm(`Remove "${item.title}" from the academy gallery? The Google Drive original will remain untouched.`)) return
        const { error } = await supabase.from('media_assets').delete().eq('id', item.id)
        if (error) throw error
        await supabase.storage.from('ga-academy-media').remove([item.storage_path])
        await render()
      }
    } catch (error) {
      showMessage(error.message || 'Media action failed.')
      if (action === 'import') await render()
    }
  })

  return { render }
}
