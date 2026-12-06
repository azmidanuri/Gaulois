import './payments.css'

const INVOICE_BUCKET = 'ga-payment-invoices'
const PROOF_BUCKET = 'ga-payment-proofs'
const MAX_INVOICE_BYTES = 10 * 1024 * 1024
const MAX_PROOF_BYTES = 5 * 1024 * 1024

export function initPaymentPortal({
  supabase,
  root,
  getUser,
  getProfile,
  getPlayers,
  header,
  backButton,
  esc,
  showMessage
}) {
  const money = value => new Intl.NumberFormat('en-SG', {
    style: 'currency',
    currency: 'SGD'
  }).format(Number(value || 0))

  const dateLabel = value => {
    if (!value) return 'Not set'
    const date = new Date(value + 'T00:00:00')
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })
  }

  const statusLabel = status => ({
    unpaid: 'Unpaid',
    submitted: 'Submitted',
    paid: 'Paid',
    pending: 'Awaiting review',
    confirmed: 'Confirmed',
    rejected: 'Rejected'
  }[status] || status)

  const statusClass = status => ({
    unpaid: 'unpaid',
    submitted: 'submitted',
    paid: 'paid',
    pending: 'submitted',
    confirmed: 'paid',
    rejected: 'rejected'
  }[status] || 'unpaid')

  async function signedUrl(bucket, path) {
    if (!path) return null
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 90)
    if (error) {
      console.error('Payment file link could not be created:', error.message)
      return null
    }
    return data?.signedUrl || null
  }

  function playerName(invoice, playerMap) {
    const player = playerMap.get(invoice.player_id)
    return player ? player.name + ' · ' + player.age_group : 'Player'
  }

  async function renderAdmin() {
    const players = getPlayers() || []
    const playerMap = new Map(players.map(player => [player.id, player]))

    const [{ data: invoices, error: invoiceError }, { data: submissions, error: submissionError }, { data: tournaments, error: tournamentError }] = await Promise.all([
      supabase.from('payment_invoices').select('*').order('created_at', { ascending: false }),
      supabase.from('payment_submissions').select('*').order('created_at', { ascending: false }).limit(60),
      supabase.from('tournaments').select('id,name,start_date').order('start_date', { ascending: true })
    ])

    if (invoiceError) throw invoiceError
    if (submissionError) throw submissionError
    if (tournamentError) throw tournamentError

    const invoiceMap = new Map((invoices || []).map(invoice => [invoice.id, invoice]))
    const pending = (submissions || []).filter(item => item.status === 'pending')
    const history = (submissions || []).filter(item => item.status !== 'pending')

    const invoiceCard = async invoice => {
      const url = await signedUrl(INVOICE_BUCKET, invoice.file_path)
      const player = playerMap.get(invoice.player_id)
      const submissionsForInvoice = (submissions || []).filter(item => item.invoice_id === invoice.id)
      const latest = submissionsForInvoice[0]
      return `
        <article class="payment-card">
          <div class="payment-card-top">
            <div>
              <button class="invoice-open-button" type="button" data-invoice-open="${esc(invoice.id)}">${esc(invoice.title)}</button>
              <small>${esc(player ? player.name + ' · ' + player.age_group : 'Player unavailable')}</small>
              ${invoice.tournament_id ? `<small>Tournament: ${esc((tournaments || []).find(t => String(t.id) === String(invoice.tournament_id))?.name || 'Tournament')}</small>` : ''}
            </div>
            <span class="payment-status ${statusClass(invoice.payment_status)}">${statusLabel(invoice.payment_status)}</span>
          </div>
          <div class="payment-meta">
            <strong>${money(invoice.amount)}</strong>
            <span>Invoice date: ${dateLabel(invoice.invoice_date)}</span>
            <span>Due: ${dateLabel(invoice.due_date)}</span>
          </div>
          ${invoice.description ? `<p class="payment-description">${esc(invoice.description)}</p>` : ''}
          <div class="payment-card-actions">
            ${url ? `<a class="secondary-btn" href="${esc(url)}" target="_blank" rel="noopener">View PDF invoice</a>` : '<span class="muted">Invoice PDF not uploaded</span>'}
            <span class="payment-history-count">${submissionsForInvoice.length} proof submission(s)</span>
          </div>
          ${latest?.status === 'rejected' ? `<p class="payment-rejection-note"><strong>Last rejection:</strong> ${esc(latest.rejection_reason || '')}</p>` : ''}
        </article>
      `
    }

    // Group by invoice month, then age group, then player name.
    // Native details elements are closed by default so the page opens compactly.
    const monthGroups = new Map()
    for (const invoice of invoices || []) {
      const dateValue = invoice.invoice_date || invoice.created_at?.slice(0, 10) || ''
      const monthKey = dateValue ? dateValue.slice(0, 7) : 'undated'
      if (!monthGroups.has(monthKey)) monthGroups.set(monthKey, [])
      monthGroups.get(monthKey).push(invoice)
    }

    const monthKeys = [...monthGroups.keys()].sort((a, b) => b.localeCompare(a))
    const invoiceGroupsHtml = await Promise.all(monthKeys.map(async monthKey => {
      const monthInvoices = monthGroups.get(monthKey)
      const monthDate = monthKey === 'undated' ? null : new Date(monthKey + '-01T00:00:00')
      const monthLabel = monthDate && !Number.isNaN(monthDate.getTime())
        ? monthDate.toLocaleDateString('en-SG', { month: 'long', year: 'numeric' })
        : 'Undated invoices'
      const ageGroups = new Map()

      for (const invoice of monthInvoices) {
        const player = playerMap.get(invoice.player_id)
        const ageGroup = player?.age_group || 'Unassigned age group'
        if (!ageGroups.has(ageGroup)) ageGroups.set(ageGroup, new Map())
        const playersInGroup = ageGroups.get(ageGroup)
        const playerKey = invoice.player_id || 'unassigned-player'
        if (!playersInGroup.has(playerKey)) {
          playersInGroup.set(playerKey, { name: player?.name || 'Player unavailable', invoices: [] })
        }
        playersInGroup.get(playerKey).invoices.push(invoice)
      }

      const ageGroupNames = [...ageGroups.keys()].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
      )
      const ageGroupHtml = await Promise.all(ageGroupNames.map(async ageGroup => {
        const playersInGroup = ageGroups.get(ageGroup)
        const playerEntries = [...playersInGroup.entries()].sort((a, b) =>
          a[1].name.localeCompare(b[1].name, undefined, { sensitivity: 'base' })
        )
        const playerHtml = await Promise.all(playerEntries.map(async ([, entry]) => {
          const cards = await Promise.all(entry.invoices.map(invoiceCard))
          return `
            <details class="invoice-group invoice-player-group">
              <summary><span>${esc(entry.name)}</span><small>${entry.invoices.length} invoice(s)</small></summary>
              <div class="invoice-group-content">${cards.join('')}</div>
            </details>
          `
        }))
        const groupCount = [...playersInGroup.values()].reduce((total, entry) => total + entry.invoices.length, 0)
        return `
          <details class="invoice-group invoice-age-group">
            <summary><span>${esc(ageGroup)}</span><small>${groupCount} invoice(s) · ${playerEntries.length} player(s)</small></summary>
            <div class="invoice-group-content">${playerHtml.join('')}</div>
          </details>
        `
      }))
      return `
        <details class="invoice-group invoice-month-group">
          <summary><span>${esc(monthLabel)}</span><small>${monthInvoices.length} invoice(s)</small></summary>
          <div class="invoice-group-content">${ageGroupHtml.join('')}</div>
        </details>
      `
    }))

    const pendingCards = await Promise.all(pending.map(async submission => {
      const invoice = invoiceMap.get(submission.invoice_id)
      const player = invoice ? playerMap.get(invoice.player_id) : null
      const proofUrl = await signedUrl(PROOF_BUCKET, submission.file_path)
      return `
        <article class="payment-card payment-review-card" data-submission-card="${submission.id}">
          <div class="payment-card-top">
            <div>
              <strong>${esc(invoice?.title || 'Invoice')}</strong>
              <small>${esc(player ? player.name + ' · ' + player.age_group : 'Player')} · ${money(invoice?.amount)}</small>
            </div>
            <span class="payment-status submitted">Awaiting review</span>
          </div>
          <p class="payment-description">Submitted ${dateLabel(submission.created_at?.slice(0, 10))}</p>
          ${proofUrl ? `<a class="payment-proof-preview" href="${esc(proofUrl)}" target="_blank" rel="noopener"><img src="${esc(proofUrl)}" alt="Payment proof screenshot"><span>Open full screenshot</span></a>` : '<p class="muted">Screenshot could not be loaded.</p>'}
          <label for="payment-reason-${submission.id}">Rejection reason (required if rejecting)</label>
          <textarea id="payment-reason-${submission.id}" rows="2" maxlength="500" placeholder="Explain what needs to be corrected"></textarea>
          <div class="payment-review-actions">
            <button class="primary-btn" type="button" data-payment-action="confirm" data-submission-id="${submission.id}">Confirm payment</button>
            <button class="danger-btn" type="button" data-payment-action="reject" data-submission-id="${submission.id}">Reject proof</button>
          </div>
        </article>
      `
    }))

    const historyCards = history.slice(0, 12).map(item => {
      const invoice = invoiceMap.get(item.invoice_id)
      const player = invoice ? playerMap.get(invoice.player_id) : null
      return `
        <div class="payment-history-row">
          <div><strong>${esc(invoice?.title || 'Invoice')}</strong><small>${esc(player?.name || 'Player')} · ${dateLabel(item.created_at?.slice(0, 10))}</small></div>
          <span class="payment-status ${statusClass(item.status)}">${statusLabel(item.status)}</span>
          ${item.status === 'rejected' ? `<small class="payment-rejection-note">${esc(item.rejection_reason || '')}</small>` : ''}
        </div>
      `
    }).join('')

    root.innerHTML = `
      ${header()}
      <main class="container payment-page">
        ${backButton()}
        <div class="page-heading">
          <h2>Payment Management</h2>
          <p class="muted">Issue invoices, review payment screenshots and record confirmations.</p>
        </div>

        <section class="management-panel payment-create-panel">
          <h3>Create player invoice</h3>
          <form id="payment-create-invoice-form" class="payment-form">
            <label for="payment-age-group">Age group</label>
            <select id="payment-age-group" name="age_group" required>
              <option value="">Select age group</option>
              ${[...new Set(players.map(player => player.age_group).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(ageGroup => `<option value="${esc(ageGroup)}">${esc(ageGroup)}</option>`).join('')}
            </select>

            <label for="payment-player">Player name</label>
            <select id="payment-player" name="player_id" required disabled>
              <option value="">Select an age group first</option>
            </select>

            <label for="payment-tournament">Tournament (optional)</label>
            <select id="payment-tournament" name="tournament_id">
              <option value="">Not linked to a tournament</option>
              ${(tournaments || []).filter(t => t.status !== 'completed').map(t => `<option value="${esc(t.id)}">${esc(t.name)} · ${dateLabel(t.start_date)}</option>`).join('')}
            </select>

            <label for="payment-title">Invoice title</label>
            <input id="payment-title" name="title" maxlength="150" required placeholder="e.g. Academy fees - Term 1">

            <label for="payment-description">Description (optional)</label>
            <textarea id="payment-description" name="description" rows="2" maxlength="1000" placeholder="Add payment details or instructions"></textarea>

            <div class="payment-form-grid">
              <div><label for="payment-amount">Amount (SGD)</label><input id="payment-amount" name="amount" type="number" min="0.01" step="0.01" required></div>
              <div><label for="payment-invoice-number">Invoice number (optional)</label><input id="payment-invoice-number" name="invoice_number" maxlength="80"></div>
              <div><label for="payment-invoice-date">Invoice date</label><input id="payment-invoice-date" name="invoice_date" type="date" required value="${new Date().toISOString().slice(0, 10)}"></div>
              <div><label for="payment-due-date">Due date</label><input id="payment-due-date" name="due_date" type="date"></div>
            </div>

            <label for="payment-invoice-file">Invoice PDF (maximum 10 MB)</label>
            <input id="payment-invoice-file" name="invoice_file" type="file" accept="application/pdf,.pdf" required>
            <button class="primary-btn" type="submit">Create invoice and upload PDF</button>
          </form>
        </section>

        <section class="payment-section">
          <div class="payment-section-heading"><h3>Payment proofs to review</h3><span>${pending.length} awaiting review</span></div>
          ${pendingCards.length ? pendingCards.join('') : '<div class="empty-state">No payment proofs are waiting for review.</div>'}
        </section>

        <section class="payment-section">
          <div class="payment-section-heading"><h3>Invoices</h3><span>${(invoices || []).length} total</span></div>
          ${invoiceGroupsHtml.length ? invoiceGroupsHtml.join('') : '<div class="empty-state">No invoices have been created yet.</div>'}
        </section>

        <section class="payment-section">
          <div class="payment-section-heading"><h3>Recent review history</h3></div>
          ${historyCards || '<div class="empty-state">No payment reviews yet.</div>'}
        </section>
      </main>
    `
  }

  async function renderParent() {
    const [{ data: invoices, error: invoiceError }, { data: submissions, error: submissionError }] = await Promise.all([
      supabase.from('payment_invoices').select('*').order('created_at', { ascending: false }),
      supabase.from('payment_submissions').select('*').order('created_at', { ascending: false })
    ])
    if (invoiceError) throw invoiceError
    if (submissionError) throw submissionError

    const players = getPlayers() || []
    const playerMap = new Map(players.map(player => [player.id, player]))
    const submissionsByInvoice = new Map()
    for (const submission of submissions || []) {
      if (!submissionsByInvoice.has(submission.invoice_id)) submissionsByInvoice.set(submission.invoice_id, [])
      submissionsByInvoice.get(submission.invoice_id).push(submission)
    }

    const cards = await Promise.all((invoices || []).map(async invoice => {
      const url = await signedUrl(INVOICE_BUCKET, invoice.file_path)
      const player = playerMap.get(invoice.player_id)
      const history = submissionsByInvoice.get(invoice.id) || []
      const latest = history[0]
      const canSubmit = invoice.payment_status === 'unpaid' && Boolean(invoice.file_path)
      return `
        <article class="payment-card">
          <div class="payment-card-top">
            <div><button class="invoice-open-button" type="button" data-invoice-open="${esc(invoice.id)}">${esc(invoice.title)}</button><small>${esc(player ? player.name + ' · ' + player.age_group : 'Player')}</small></div>
            <span class="payment-status ${statusClass(invoice.payment_status)}">${statusLabel(invoice.payment_status)}</span>
          </div>
          <div class="payment-meta"><strong>${money(invoice.amount)}</strong><span>Invoice date: ${dateLabel(invoice.invoice_date)}</span><span>Due: ${dateLabel(invoice.due_date)}</span></div>
          ${invoice.description ? `<p class="payment-description">${esc(invoice.description)}</p>` : ''}
          ${url ? `<a class="secondary-btn payment-view-invoice" href="${esc(url)}" target="_blank" rel="noopener">View PDF invoice</a>` : '<p class="muted">Invoice PDF is not available yet.</p>'}
          ${latest?.status === 'rejected' ? `<div class="payment-rejection-note"><strong>Payment proof rejected:</strong> ${esc(latest.rejection_reason || 'Please contact the academy.')}</div>` : ''}
          ${invoice.payment_status === 'submitted' ? '<p class="payment-waiting-note">Your screenshot has been submitted. The academy will review it shortly.</p>' : ''}
          ${canSubmit ? `
            <form class="payment-proof-form" data-invoice-id="${invoice.id}">
              <label for="proof-${invoice.id}">${latest?.status === 'rejected' ? 'Upload a corrected payment screenshot' : 'Upload payment screenshot'}</label>
              <input id="proof-${invoice.id}" name="proof_file" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" required>
              <small>JPG or PNG only · Maximum 5 MB</small>
              <button class="primary-btn" type="submit">${latest?.status === 'rejected' ? 'Resubmit payment proof' : 'Submit payment proof'}</button>
            </form>
          ` : ''}
          ${history.length ? `
            <details class="payment-submission-history">
              <summary>Payment submission history (${history.length})</summary>
              ${history.map(item => `
                <div class="payment-history-row">
                  <div><strong>${statusLabel(item.status)}</strong><small>${dateLabel(item.created_at?.slice(0, 10))}</small></div>
                  <span class="payment-status ${statusClass(item.status)}">${statusLabel(item.status)}</span>
                  ${item.rejection_reason ? `<small class="payment-rejection-note">${esc(item.rejection_reason)}</small>` : ''}
                </div>
              `).join('')}
            </details>
          ` : ''}
        </article>
      `
    }))

    root.innerHTML = `
      ${header()}
      <main class="container payment-page">
        ${backButton()}
        <div class="page-heading">
          <h2>Payments</h2>
          <p class="muted">View academy invoices and submit proof of bank transfer or PayNow payment.</p>
        </div>
        <div class="payment-parent-note">Payment is made separately by bank transfer or PayNow. Upload your payment screenshot here so the academy can verify it.</div>
        ${cards.length ? cards.join('') : '<div class="empty-state">There are no invoices for your linked player accounts yet.</div>'}
      </main>
    `
  }

  async function renderInvoiceDetail(invoiceId) {
    const role = getProfile()?.role
    if (!['admin', 'parent'].includes(role)) throw new Error('You do not have access to this invoice.')
    const [{ data: invoice, error: invoiceError }, { data: submissions, error: submissionError }] = await Promise.all([
      supabase.from('payment_invoices').select('*').eq('id', invoiceId).single(),
      supabase.from('payment_submissions').select('*').eq('invoice_id', invoiceId).order('created_at', { ascending: false })
    ])
    if (invoiceError) throw invoiceError
    if (submissionError) throw submissionError
    if (!invoice) throw new Error('Invoice could not be found.')
    const player = (getPlayers() || []).find(item => String(item.id) === String(invoice.player_id))
    const invoiceUrl = await signedUrl(INVOICE_BUCKET, invoice.file_path)
    let tournamentName = 'Not linked'
    if (invoice.tournament_id) {
      const { data, error } = await supabase.from('tournaments').select('name').eq('id', invoice.tournament_id).maybeSingle()
      if (error) throw error
      tournamentName = data?.name || 'Tournament'
    }
    const proofCards = await Promise.all((submissions || []).map(async submission => {
      const proofUrl = await signedUrl(PROOF_BUCKET, submission.file_path)
      const pending = submission.status === 'pending'
      return '<article class="payment-card payment-detail-proof" data-submission-card="' + esc(submission.id) + '">' +
        '<div class="payment-card-top"><div><strong>Payment proof</strong><small>Submitted ' + dateLabel(submission.created_at?.slice(0, 10)) + '</small></div>' +
        '<span class="payment-status ' + statusClass(submission.status) + '">' + statusLabel(submission.status) + '</span></div>' +
        (proofUrl ? '<a class="payment-proof-preview payment-detail-proof-image" href="' + esc(proofUrl) + '" target="_blank" rel="noopener"><img src="' + esc(proofUrl) + '" alt="Payment proof screenshot"><span>Open full screenshot</span></a>' : '<p class="muted">Screenshot could not be loaded.</p>') +
        (submission.rejection_reason ? '<p class="payment-rejection-note"><strong>Rejection reason:</strong> ' + esc(submission.rejection_reason) + '</p>' : '') +
        (role === 'admin' && pending ? '<label for="payment-detail-reason-' + esc(submission.id) + '">Rejection reason (required if rejecting)</label><textarea id="payment-detail-reason-' + esc(submission.id) + '" rows="2" maxlength="500" placeholder="Explain what needs to be corrected"></textarea><div class="payment-review-actions"><button class="primary-btn" type="button" data-payment-action="confirm" data-submission-id="' + esc(submission.id) + '">Confirm payment</button><button class="danger-btn" type="button" data-payment-action="reject" data-submission-id="' + esc(submission.id) + '">Reject proof</button></div>' : '') +
        '</article>'
    }))
    const latest = submissions?.[0]
    const canSubmit = role === 'parent' && invoice.payment_status === 'unpaid' && Boolean(invoice.file_path)
    root.innerHTML = header() +
      '<main class="container payment-page payment-detail-page">' +
      '<button class="secondary-btn payment-detail-back" type="button" data-payment-back>← Back to invoices</button>' +
      '<div class="page-heading"><h2>' + esc(invoice.title) + '</h2><p class="muted">' + esc(player ? player.name + ' · ' + player.age_group : 'Player unavailable') + '</p></div>' +
      '<section class="management-panel payment-detail-summary"><div class="payment-card-top"><h3>Fee details</h3><span class="payment-status ' + statusClass(invoice.payment_status) + '">' + statusLabel(invoice.payment_status) + '</span></div>' +
      '<div class="payment-detail-grid">' +
      '<div><small>Amount</small><strong>' + money(invoice.amount) + '</strong></div>' +
      '<div><small>Invoice number</small><strong>' + esc(invoice.invoice_number || 'Not provided') + '</strong></div>' +
      '<div><small>Invoice date</small><strong>' + dateLabel(invoice.invoice_date) + '</strong></div>' +
      '<div><small>Due date</small><strong>' + dateLabel(invoice.due_date) + '</strong></div>' +
      '<div><small>Tournament</small><strong>' + esc(tournamentName) + '</strong></div>' +
      '<div><small>Created</small><strong>' + dateLabel(invoice.created_at?.slice(0, 10)) + '</strong></div></div>' +
      (invoice.description ? '<p class="payment-description">' + esc(invoice.description) + '</p>' : '') +
      '<div class="payment-card-actions">' + (invoiceUrl ? '<a class="secondary-btn" href="' + esc(invoiceUrl) + '" target="_blank" rel="noopener">View PDF invoice</a>' : '<span class="muted">Invoice PDF not uploaded</span>') + '</div>' +
      (latest?.status === 'rejected' ? '<p class="payment-rejection-note"><strong>Latest rejection:</strong> ' + esc(latest.rejection_reason || 'No reason provided') + '</p>' : '') +
      (invoice.payment_status === 'submitted' ? '<p class="payment-waiting-note">Payment proof submitted and awaiting academy review.</p>' : '') +
      (canSubmit ? '<form class="payment-proof-form" data-invoice-id="' + esc(invoice.id) + '"><label for="proof-detail-' + esc(invoice.id) + '">' + (latest?.status === 'rejected' ? 'Upload a corrected payment screenshot' : 'Upload payment screenshot') + '</label><input id="proof-detail-' + esc(invoice.id) + '" name="proof_file" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" required><small>JPG or PNG only · Maximum 5 MB</small><button class="primary-btn" type="submit">' + (latest?.status === 'rejected' ? 'Resubmit payment proof' : 'Submit payment proof') + '</button></form>' : '') +
      '</section><section class="payment-section"><div class="payment-section-heading"><h3>Payment proof history</h3><span>' + (submissions || []).length + ' submission(s)</span></div>' +
      (proofCards.length ? proofCards.join('') : '<div class="empty-state">No payment proof has been submitted for this invoice.</div>') +
      '</section></main>'
  }

  async function render() {
    const role = getProfile()?.role
    if (role === 'coach') {
      throw new Error('Payment information is not available to Coach accounts.')
    }
    if (role === 'admin') return renderAdmin()
    if (role === 'parent') return renderParent()
    throw new Error('Your account does not have access to payment information.')
  }

  async function createInvoice(form) {
    if (getProfile()?.role !== 'admin') throw new Error('Only administrators can create invoices.')
    const data = new FormData(form)
    const playerId = String(data.get('player_id') || '')
    const tournamentId = String(data.get('tournament_id') || '') || null
    const title = String(data.get('title') || '').trim()
    const amount = Number(data.get('amount'))
    const invoiceDate = String(data.get('invoice_date') || '')
    const dueDate = String(data.get('due_date') || '') || null
    const file = data.get('invoice_file')

    if (!playerId || !title || !Number.isFinite(amount) || amount <= 0 || !invoiceDate) {
      throw new Error('Please complete the player, title, amount and invoice date.')
    }

    if (tournamentId) {
      const selectedPlayer = (getPlayers() || []).find(player => String(player.id) === playerId)
      const { data: eligibleGroups, error: groupError } = await supabase.from('tournament_age_groups').select('age_group').eq('tournament_id', tournamentId)
      if (groupError) throw groupError
      if (!selectedPlayer || !(eligibleGroups || []).some(group => group.age_group === selectedPlayer.age_group)) {
        throw new Error('The selected player is not in an age group eligible for this tournament.')
      }
    }

    if (!(file instanceof File) || file.type !== 'application/pdf' || file.size > MAX_INVOICE_BYTES) {
      throw new Error('Please select a PDF invoice no larger than 10 MB.')
    }
    if (dueDate && dueDate < invoiceDate) throw new Error('The due date cannot be earlier than the invoice date.')

    const { data: invoice, error: insertError } = await supabase
      .from('payment_invoices')
      .insert({
        player_id: playerId,
        tournament_id: tournamentId,
        title,
        description: String(data.get('description') || '').trim() || null,
        amount,
        invoice_number: String(data.get('invoice_number') || '').trim() || null,
        invoice_date: invoiceDate,
        due_date: dueDate,
        created_by: getUser().id
      })
      .select('id')
      .single()

    if (insertError) throw insertError

    const path = invoice.id + '/' + crypto.randomUUID() + '.pdf'
    const { error: uploadError } = await supabase.storage
      .from(INVOICE_BUCKET)
      .upload(path, file, { contentType: 'application/pdf', upsert: false })

    if (uploadError) {
      await supabase.from('payment_invoices').delete().eq('id', invoice.id)
      throw new Error('Invoice was created but its PDF upload failed: ' + uploadError.message)
    }

    const { error: pathError } = await supabase
      .from('payment_invoices')
      .update({ file_path: path })
      .eq('id', invoice.id)

    if (pathError) {
      await supabase.storage.from(INVOICE_BUCKET).remove([path])
      await supabase.from('payment_invoices').delete().eq('id', invoice.id)
      throw new Error('The PDF uploaded but could not be linked to the invoice: ' + pathError.message)
    }

    showMessage('Invoice created and PDF uploaded successfully.')
    await render()
  }

  async function submitProof(form) {
    if (getProfile()?.role !== 'parent') throw new Error('Only parent accounts can submit payment proof.')
    const invoiceId = form.dataset.invoiceId
    const file = form.querySelector('input[type="file"]')?.files?.[0]
    if (!file) throw new Error('Please select a payment screenshot.')
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > MAX_PROOF_BYTES) {
      throw new Error('Please upload a JPG or PNG image no larger than 5 MB.')
    }

    const extension = file.type === 'image/png' ? 'png' : 'jpg'
    const path = invoiceId + '/' + getUser().id + '/' + crypto.randomUUID() + '.' + extension
    const { error: uploadError } = await supabase.storage
      .from(PROOF_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false })

    if (uploadError) throw new Error('The screenshot could not be uploaded: ' + uploadError.message)

    const { error: submitError } = await supabase.rpc('ga_submit_payment_proof', {
      p_invoice_id: invoiceId,
      p_file_path: path
    })

    if (submitError) {
      await supabase.storage.from(PROOF_BUCKET).remove([path])
      throw new Error(submitError.message)
    }

    showMessage('Payment screenshot submitted. The academy will review it.')
    await render()
  }

  async function reviewSubmission(button) {
    if (getProfile()?.role !== 'admin') throw new Error('Only administrators can review payments.')
    const submissionId = button.dataset.submissionId
    const decision = button.dataset.paymentAction === 'confirm' ? 'confirmed' : 'rejected'
    const card = button.closest('[data-submission-card]')
    const reason = card?.querySelector('textarea')?.value.trim() || ''

    if (decision === 'rejected' && !reason) {
      showMessage('Please enter a reason before rejecting this payment proof.')
      card?.querySelector('textarea')?.focus()
      return
    }

    if (decision === 'confirmed' && !window.confirm('Confirm that this payment has been received?')) return

    const { error } = await supabase.rpc('ga_review_payment_submission', {
      p_submission_id: submissionId,
      p_decision: decision,
      p_rejection_reason: decision === 'rejected' ? reason : null
    })
    if (error) throw error

    showMessage(decision === 'confirmed' ? 'Payment confirmed and recorded.' : 'Payment proof rejected. The parent can resubmit.')
    await render()
  }

  root.addEventListener('change', event => {
    if (event.target?.id !== 'payment-age-group') return
    const ageGroup = event.target.value
    const playerSelect = root.querySelector('#payment-player')
    if (!playerSelect) return

    const matchingPlayers = (getPlayers() || [])
      .filter(player => player.age_group === ageGroup)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))

    playerSelect.innerHTML = ageGroup
      ? '<option value="">Select player name</option>' + matchingPlayers.map(player => `<option value="${esc(player.id)}">${esc(player.name)}</option>`).join('')
      : '<option value="">Select an age group first</option>'
    playerSelect.disabled = !ageGroup || matchingPlayers.length === 0
    if (ageGroup && matchingPlayers.length === 0) {
      playerSelect.innerHTML = '<option value="">No players in this age group</option>'
    }
  })

  root.addEventListener('submit', async event => {
    const form = event.target
    if (form.id !== 'payment-create-invoice-form' && !form.matches('.payment-proof-form')) return
    event.preventDefault()
    try {
      if (form.id === 'payment-create-invoice-form') await createInvoice(form)
      else await submitProof(form)
    } catch (error) {
      console.error('Payment action failed:', error)
      showMessage(error.message || 'The payment action could not be completed.')
    }
  })

  root.addEventListener('click', async event => {
    const back = event.target.closest('[data-payment-back]')
    if (back) {
      try { await render() } catch (error) { showMessage(error.message || 'Invoices could not be loaded.') }
      return
    }
    const openInvoice = event.target.closest('[data-invoice-open]')
    if (openInvoice) {
      try { await renderInvoiceDetail(openInvoice.dataset.invoiceOpen) }
      catch (error) { console.error('Invoice detail failed:', error); showMessage(error.message || 'Invoice details could not be loaded.') }
      return
    }
    const button = event.target.closest('[data-payment-action]')
    if (!button) return
    try {
      await reviewSubmission(button)
    } catch (error) {
      console.error('Payment review failed:', error)
      showMessage(error.message || 'The payment review could not be completed.')
    }
  })

  return { render }
}
