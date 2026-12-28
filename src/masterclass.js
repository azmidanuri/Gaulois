const WAIVER_VERSION = '2026-12-28-masterclass-v1'
const WAIVER = [
  'As the parent or legal guardian of the named participant, I acknowledge and agree to the following terms in consideration of Gaulois Aerion Academy enrolling my child in its activities:',
  'Gaulois Aerion Academy, led by staff and volunteers, will not be held liable for any damages, losses, or injuries the participant may sustain.',
  'I confirm that the participant is physically fit to engage in football training and matches. I accept all risks involved and will not hold Gaulois Aerion Academy, its staff, committee members, volunteers, and/or coaches responsible. The participant agrees to follow all rules and instructions given by the coaches or volunteers during activities.',
  'Recognising that football involves physical contact, I understand and accept that Gaulois Aerion Academy, its coaches, committee members and volunteers are not liable for any injuries incurred during participation.',
  'I release Gaulois Aerion Academy, its volunteers, committee members and coaches from any liability regarding property damage, loss, injuries, or death, whether or not resulting from negligence or recklessness on their part, occurring during ordinary activities.',
  'I consent to the use and sharing of my personal information by Gaulois Aerion Academy for the purposes of managing and organizing events and activities, addressing inquiries, and obtaining feedback. I agree to be contacted via email and phone.',
  'I grant permission for Gaulois Aerion Academy to capture photos and videos of the participant during training sessions and events for use on the academy’s website, social media, and other promotional materials.'
]
const COUNTRIES = 'Afghanistan,Albania,Algeria,Andorra,Angola,Antigua and Barbuda,Argentina,Armenia,Australia,Austria,Azerbaijan,Bahamas,Bahrain,Bangladesh,Barbados,Belarus,Belgium,Belize,Benin,Bhutan,Bolivia,Bosnia and Herzegovina,Botswana,Brazil,Brunei,Bulgaria,Burkina Faso,Burundi,Cambodia,Cameroon,Canada,Cape Verde,Central African Republic,Chad,Chile,China,Colombia,Comoros,Congo,Costa Rica,Croatia,Cuba,Cyprus,Czechia,Denmark,Djibouti,Dominica,Dominican Republic,Ecuador,Egypt,El Salvador,Equatorial Guinea,Eritrea,Estonia,Eswatini,Ethiopia,Fiji,Finland,France,Gabon,Gambia,Georgia,Germany,Ghana,Greece,Grenada,Guatemala,Guinea,Guinea-Bissau,Guyana,Haiti,Honduras,Hungary,Iceland,India,Indonesia,Iran,Iraq,Ireland,Israel,Italy,Jamaica,Japan,Jordan,Kazakhstan,Kenya,Kiribati,Kuwait,Kyrgyzstan,Laos,Latvia,Lebanon,Lesotho,Liberia,Libya,Liechtenstein,Lithuania,Luxembourg,Madagascar,Malawi,Malaysia,Maldives,Mali,Malta,Marshall Islands,Mauritania,Mauritius,Mexico,Micronesia,Moldova,Monaco,Mongolia,Montenegro,Morocco,Mozambique,Myanmar,Namibia,Nauru,Nepal,Netherlands,New Zealand,Nicaragua,Niger,Nigeria,North Korea,North Macedonia,Norway,Oman,Pakistan,Palau,Panama,Papua New Guinea,Paraguay,Peru,Philippines,Poland,Portugal,Qatar,Romania,Russia,Rwanda,Saint Kitts and Nevis,Saint Lucia,Saint Vincent and the Grenadines,Samoa,San Marino,Sao Tome and Principe,Saudi Arabia,Senegal,Serbia,Seychelles,Sierra Leone,Singapore,Slovakia,Slovenia,Solomon Islands,Somalia,South Africa,South Korea,South Sudan,Spain,Sri Lanka,Sudan,Suriname,Sweden,Switzerland,Syria,Taiwan,Tajikistan,Tanzania,Thailand,Timor-Leste,Togo,Tonga,Trinidad and Tobago,Tunisia,Turkey,Turkmenistan,Tuvalu,Uganda,Ukraine,United Arab Emirates,United Kingdom,United States,Uruguay,Uzbekistan,Vanuatu,Vatican City,Venezuela,Vietnam,Yemen,Zambia,Zimbabwe'.split(',')
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const field = (label, name, type = 'text', required = true, value = '') =>
  '<label for="mc-' + name + '">' + label + (required ? ' *' : '') + '</label><input id="mc-' + name + '" name="' + name + '" type="' + type + '" ' + (required ? 'required ' : '') + 'value="' + esc(value) + '">'
const countryOptions = selected => COUNTRIES.map(country => '<option value="' + esc(country) + '" ' + (country === selected ? 'selected' : '') + '>' + esc(country) + '</option>').join('')
const waiverHtml = WAIVER.map(text => '<p>' + esc(text) + '</p>').join('')
const statusOptions = [['pending','Pending review'],['reviewing','Under review'],['approved','Approved'],['rejected','Rejected'],['withdrawn','Withdrawn by parent']]
const paymentOptions = [['unpaid','Unpaid'],['paid','Paid']]

export function initMasterclassPortal({ supabase, root, getUser, getProfile, navigate, isAdmin, showMessage }) {
  let selectedId = null

  function renderParentPage() {
    if (getProfile()?.role !== 'parent') return '<main class="container"><div class="empty-state">Masterclass registration is available to parent accounts only.</div></main>'
    const user = getUser() || {}
    const parts = String(getProfile()?.full_name || '').trim().split(/\s+/)
    const first = parts.shift() || ''
    const last = parts.join(' ')
    return `
      <main class="container trial-admin-page masterclass-page">
        <button type="button" class="back-btn" data-action="masterclass-home">← Back to Dashboard</button>
        <div class="page-heading"><span class="ga-dashboard-eyebrow">GAULOIS AERION ACADEMY</span><h2>Masterclass Registration</h2><p class="muted">Wednesday · 4:00–5:00pm · SGD $30 per player</p></div>
        <section class="trial-detail-card">
          <div class="npr-fee-panel"><small>MASTERCLASS LESSON</small><strong>SGD $30 per player</strong><p>Choose one session category for each player. Submit a separate application for each player.</p><small>Payment is not collected in this form. The application will be recorded as unpaid until the academy updates it.</small></div>
          <form id="masterclass-registration-form">
            <h3>01 — Player Information</h3>
            <div class="npr-two-col">${field('First Name','player_first_name')}${field('Last Name','player_last_name')}</div>
            ${field('Date of Birth','date_of_birth','date')}
            <label for="mc-gender">Gender *</label><select id="mc-gender" name="gender" required><option value="">Select gender</option><option>Female</option><option>Male</option></select>
            <label for="mc-nationality">Nationality *</label><select id="mc-nationality" name="nationality" required>${countryOptions('Singapore')}</select>
            ${field('IC or Passport Number','identity_number')}
            <label for="mc-experience">Player’s Experience *</label><select id="mc-experience" name="experience" required><option value="">Select experience</option><option>No experience</option><option>Less than 1 year</option><option>More than 1 year</option></select>
            <label for="mc-leagues">Leagues &amp; Tournaments Participated In</label><textarea id="mc-leagues" name="leagues_participated" rows="3" maxlength="2000"></textarea>
            ${field('Siblings in the Academy','siblings','text',false)}
            <label for="mc-medical">Medical Conditions &amp; Requirements *</label><textarea id="mc-medical" name="medical_conditions" rows="3" required maxlength="3000"></textarea>
            ${field('Preferred Start Date','preferred_start_date','date',false)}
            <h3>02 — Masterclass Category</h3>
            <div class="masterclass-category-options">
              <label><input type="radio" name="masterclass_type" value="outfield" required><span><strong>Outfield Player</strong><small>SGD $30 per player</small></span></label>
              <label><input type="radio" name="masterclass_type" value="goalkeeper" required><span><strong>Goalkeeper (GK)</strong><small>SGD $30 per player</small></span></label>
            </div>
            <h3>03 — Parent / Emergency Contact</h3>
            <div class="npr-two-col">${field('Parent First Name','parent_first_name','text',true,first)}${field('Parent Last Name','parent_last_name','text',true,last)}</div>
            ${field('Relationship to Player','parent_relationship')}
            ${field('Parent’s Email','parent_email','email',true,user.email || '')}
            ${field('Parent’s Phone','parent_phone','tel')}
            ${field('Address Line 1','address_line_1')}
            ${field('Address Line 2','address_line_2','text',false)}
            <div class="npr-two-col">${field('Postal Code','postal_code')}<label for="mc-parent-country">Country *</label><select id="mc-parent-country" name="parent_country" required>${countryOptions('Singapore')}</select></div>
            <h3>04 — How Did You Hear About Us?</h3>
            <label for="mc-referral">Referral source *</label><select id="mc-referral" name="referral_source" required><option value="">Select an option</option><option>Social Media (Facebook, Instagram etc)</option><option>Search Engine (Google, Yahoo etc)</option><option>Friend or Family Recommendation</option><option>Expat Living Editorial</option><option>Others</option></select>
            <section class="trial-waiver-section">
              <h3>05 — Waiver: Disclaimer, Release &amp; Discharge</h3><p class="trial-waiver-intro">Please read the full waiver before submitting.</p>
              <div class="trial-waiver-frame"><div class="trial-waiver-scroll" tabindex="0" role="region" aria-label="Waiver terms. Scroll within this box to read all terms."><h4>WAIVER: DISCLAIMER, RELEASE &amp; DISCHARGE</h4>${waiverHtml}</div><div class="trial-waiver-scroll-hint"><span>Scroll inside this box to read the complete waiver</span>⌄</div></div>
              <label class="trial-waiver-acceptance" for="mc-waiver"><input type="checkbox" id="mc-waiver" name="waiver_accepted" required><span>By checking this box, you agree that you have read and understood this WAIVER: DISCLAIMER, RELEASE &amp; DISCHARGE.</span></label>
            </section>
            <button type="submit" class="primary-btn">SUBMIT MASTERCLASS APPLICATION</button>
          </form>
        </section>
      </main>`
  }

  function renderConfirmation(row) {
    return `
      <main class="container trial-admin-page"><section class="trial-detail-card trial-confirmation-content">
        <div class="trial-confirmation-icon">✓</div><span class="login-eyebrow">APPLICATION RECEIVED</span>
        <h2>Thank you, ${esc(row.parent_first_name)}.</h2>
        <p class="login-description">The Masterclass application for ${esc(row.player_first_name)} ${esc(row.player_last_name)} has been received.</p>
        <div class="trial-confirmation-summary"><div><span>Masterclass</span><strong>${row.masterclass_type === 'goalkeeper' ? 'Goalkeeper (GK)' : 'Outfield Player'}</strong></div><div><span>Schedule</span><strong>Wednesday · 4:00–5:00pm</strong></div><div><span>Fee</span><strong>SGD $30</strong></div><div><span>Payment</span><strong>Unpaid — payment not collected in app</strong></div></div>
        <button type="button" class="primary-btn" data-action="masterclass-home">Back to Dashboard</button>
      </section></main>`
  }

  async function submit(form) {
    if (getProfile()?.role !== 'parent') throw new Error('Only parent accounts can submit Masterclass applications.')
    const values = new FormData(form)
    const payload = {}
    ;['player_first_name','player_last_name','date_of_birth','gender','nationality','identity_number','experience','leagues_participated','siblings','medical_conditions','preferred_start_date','masterclass_type','parent_first_name','parent_last_name','parent_relationship','parent_email','parent_phone','address_line_1','address_line_2','postal_code','parent_country','referral_source'].forEach(key => {
      payload[key] = String(values.get(key) || '').trim() || null
    })
    payload.parent_id = getUser().id
    payload.masterclass_fee = 30
    payload.parent_email = payload.parent_email.toLowerCase()
    payload.waiver_accepted = values.get('waiver_accepted') === 'on'
    payload.waiver_version = WAIVER_VERSION
    payload.status = 'pending'
    payload.payment_status = 'unpaid'
    if (!payload.masterclass_type) throw new Error('Please choose Outfield Player or Goalkeeper (GK).')
    const button = form.querySelector('[type="submit"]')
    button.disabled = true
    button.textContent = 'Submitting…'
    const { error } = await supabase.from('masterclass_applications').insert(payload)
    if (error) {
      button.disabled = false
      button.textContent = 'SUBMIT MASTERCLASS APPLICATION'
      throw error
    }
    root.innerHTML = renderConfirmation(payload)
  }


  async function renderParentApplications() {
    if (getProfile()?.role !== 'parent') return '<main class="container"><div class="empty-state">Only parent accounts can view their Masterclass applications.</div></main>'
    const { data, error } = await supabase
      .from('masterclass_applications')
      .select('id,player_first_name,player_last_name,masterclass_type,status,payment_status,masterclass_fee,created_at')
      .eq('parent_id', getUser().id)
      .order('created_at', { ascending: false })
    if (error) return '<main class="container trial-admin-page"><button type="button" class="back-btn" data-action="masterclass-home">← Back to Dashboard</button><div class="empty-state">Your Masterclass applications could not be loaded. ' + esc(error.message) + '</div></main>'
    const rows = data || []
    const statusLabel = value => statusOptions.find(option => option[0] === value)?.[1] || value || 'Pending review'
    const statusClass = value => value === 'approved' ? 'success' : value === 'rejected' || value === 'withdrawn' ? 'danger' : value === 'reviewing' ? 'info' : 'warning'
    return `
      <main class="container trial-admin-page masterclass-page">
        <button type="button" class="back-btn" data-action="masterclass-home">← Back to Dashboard</button>
        <div class="page-heading"><span class="ga-dashboard-eyebrow">PARENT PORTAL</span><h2>My Masterclass Applications</h2><p class="muted">Track the review and payment status for each player you have registered.</p></div>
        <div class="masterclass-parent-list">
          ${rows.length ? rows.map(row => `
            <article class="trial-detail-card masterclass-parent-application">
              <div class="masterclass-parent-application-heading">
                <div><span class="ga-dashboard-eyebrow">PLAYER</span><h3>${esc(row.player_first_name)} ${esc(row.player_last_name)}</h3><p class="muted">${row.masterclass_type === 'goalkeeper' ? 'Goalkeeper (GK)' : 'Outfield Player'} · Submitted ${esc(new Date(row.created_at).toLocaleDateString('en-SG',{timeZone:'Asia/Singapore'}))}</p></div>
                <span class="trial-application-status trial-status-${statusClass(row.status)}">${esc(statusLabel(row.status))}</span>
              </div>
              <div class="trial-detail-grid">
                <div><span>Schedule</span><strong>Wednesday · 4:00–5:00pm</strong></div>
                <div><span>Fee</span><strong>SGD ${Number(row.masterclass_fee ?? 30).toFixed(2)}</strong></div>
                <div><span>Application status</span><strong>${esc(statusLabel(row.status))}</strong></div>
                <div><span>Payment status</span><strong>${row.payment_status === 'paid' ? 'Paid' : 'Unpaid'}</strong></div>
              </div>
              ${['pending','reviewing'].includes(row.status) && row.payment_status !== 'paid' ? '<button type="button" class="masterclass-withdraw-btn" data-action="masterclass-withdraw" data-id="'+esc(row.id)+'">Withdraw application</button><p class="masterclass-withdraw-hint">You can withdraw while the application is awaiting review. Contact the academy if it has been approved or payment has been made.</p>' : ''}
            </article>`).join('') : '<div class="empty-state">You have not submitted any Masterclass applications yet.</div>'}
        </div>
        <button type="button" class="primary-btn" data-action="page" data-page="masterclass-register">Register another player</button>
      </main>`
  }

  async function renderAdminPage() {
    if (!isAdmin()) return '<main class="container"><div class="empty-state">Only administrators can manage Masterclass applications.</div></main>'
    const { data, error } = await supabase.from('masterclass_applications').select('*').order('created_at', { ascending: false })
    if (error) return '<main class="container"><button class="back-btn" data-action="masterclass-home">← Back to Dashboard</button><div class="empty-state">Masterclass applications could not be loaded. Apply the Masterclass database migration first. ' + esc(error.message) + '</div></main>'
    const rows = data || []
    const selected = rows.find(row => row.id === selectedId)
    const count = value => rows.filter(row => row.status === value).length
    const paid = rows.filter(row => row.payment_status === 'paid').length
    if (selected) return `
      <main class="container trial-admin-page">
        <button type="button" class="back-btn" data-action="masterclass-list">← Back to Masterclass Applications</button>
        <div class="page-heading"><h2>${esc(selected.player_first_name)} ${esc(selected.player_last_name)}</h2><p class="muted">Masterclass application · ${esc(new Date(selected.created_at).toLocaleString('en-SG',{timeZone:'Asia/Singapore'}))}</p></div>
        <section class="trial-detail-card">
          <h3>Player information</h3><div class="trial-detail-grid">
            ${[['Date of birth',selected.date_of_birth],['Gender',selected.gender],['Nationality',selected.nationality],['IC / Passport',selected.identity_number],['Experience',selected.experience],['Preferred start',selected.preferred_start_date],['Medical conditions',selected.medical_conditions],['Leagues / tournaments',selected.leagues_participated],['Siblings',selected.siblings],['Masterclass category',selected.masterclass_type === 'goalkeeper' ? 'Goalkeeper (GK)' : 'Outfield Player']].map(([label,value]) => '<div><span>'+label+'</span><strong>'+esc(value || 'Not provided')+'</strong></div>').join('')}
          </div>
          <h3>Parent / emergency contact</h3><div class="trial-detail-grid">
            ${[['Parent',selected.parent_first_name+' '+selected.parent_last_name],['Relationship',selected.parent_relationship],['Email',selected.parent_email],['Phone',selected.parent_phone],['Address',[selected.address_line_1,selected.address_line_2,selected.postal_code,selected.parent_country].filter(Boolean).join(', ')],['Referral',selected.referral_source]].map(([label,value]) => '<div><span>'+label+'</span><strong>'+esc(value || 'Not provided')+'</strong></div>').join('')}
          </div>
          <div class="trial-detail-note"><span>Waiver</span><p>Accepted · ${esc(selected.waiver_version)} · ${esc(selected.waiver_accepted_at)}</p></div>
          <h3>Review application</h3>
          <form id="masterclass-review-form" data-id="${esc(selected.id)}">
            <label for="mc-review-status">Application status</label><select id="mc-review-status" name="status">${statusOptions.map(([value,label])=>'<option value="'+value+'" '+(selected.status===value?'selected':'')+'>'+label+'</option>').join('')}</select>
            <label for="mc-payment-status">Payment status · SGD $30</label><select id="mc-payment-status" name="payment_status">${paymentOptions.map(([value,label])=>'<option value="'+value+'" '+(selected.payment_status===value?'selected':'')+'>'+label+'</option>').join('')}</select>
            <label for="mc-admin-notes">Internal notes</label><textarea id="mc-admin-notes" name="admin_notes" rows="3" maxlength="3000">${esc(selected.admin_notes || '')}</textarea>
            <button type="submit" class="primary-btn">Save Application Update</button><p id="mc-review-feedback" class="trial-save-feedback" role="status" aria-live="polite"></p>
          </form>
        </section>
      </main>`
    return `
      <main class="container trial-admin-page">
        <button type="button" class="back-btn" data-action="masterclass-home">← Back to Dashboard</button>
        <div class="page-heading"><h2>Masterclass Applications</h2><p class="muted">Standalone applications · SGD $30 per player · Wednesday 4:00–5:00pm</p></div>
        <section class="trial-admin-stats"><div><strong>${rows.length}</strong><span>Total</span></div><div><strong>${count('pending')}</strong><span>Pending</span></div><div><strong>${count('reviewing')}</strong><span>Reviewing</span></div><div><strong>${paid}</strong><span>Paid</span></div></section>
        <div class="trial-application-list">${rows.length ? rows.map(row => `
          <button type="button" class="trial-application-item" data-action="masterclass-view" data-id="${esc(row.id)}">
            <span class="trial-application-main"><strong>${esc(row.player_first_name)} ${esc(row.player_last_name)}</strong><small>${row.masterclass_type === 'goalkeeper' ? 'Goalkeeper (GK)' : 'Outfield Player'} · Parent: ${esc(row.parent_first_name)} ${esc(row.parent_last_name)} · ${esc(row.parent_phone)}</small><small>SGD $30 · ${esc(new Date(row.created_at).toLocaleDateString('en-SG',{timeZone:'Asia/Singapore'}))}</small></span>
            <span class="trial-application-status trial-status-${row.status === 'approved' ? 'success' : row.status === 'rejected' || row.status === 'withdrawn' ? 'danger' : row.status === 'reviewing' ? 'info' : 'warning'}">${esc(statusOptions.find(option => option[0] === row.status)?.[1] || row.status)}</span><span class="trial-application-status trial-status-${row.payment_status === 'paid' ? 'success' : 'warning'}">${row.payment_status === 'paid' ? 'Paid' : 'Unpaid'}</span>
          </button>`).join('') : '<div class="empty-state">No Masterclass applications received yet.</div>'}</div>
      </main>`
  }

  async function saveReview(form) {
    if (!isAdmin()) throw new Error('Only administrators can update Masterclass applications.')
    const values = new FormData(form)
    const id = form.dataset.id
    const update = { status: values.get('status'), payment_status: values.get('payment_status'), admin_notes: String(values.get('admin_notes') || '').trim(), updated_at: new Date().toISOString() }
    const { data, error } = await supabase.from('masterclass_applications').update(update).eq('id', id).select('id,status,payment_status,admin_notes').single()
    if (error) throw error
    if (!data?.id || data.status !== update.status || data.payment_status !== update.payment_status || data.admin_notes !== update.admin_notes) throw new Error('The application update could not be confirmed. Please refresh and try again.')
    root.innerHTML = await renderAdminPage()
    const feedback = root.querySelector('#mc-review-feedback')
    if (feedback) feedback.textContent = 'Application updated successfully.'
  }

  root.addEventListener('submit', async event => {
    if (event.target.id === 'masterclass-registration-form') {
      event.preventDefault()
      const button = event.target.querySelector('[type="submit"]')
      try { await submit(event.target) } catch (error) { console.error(error); showMessage(error.message || 'The Masterclass application could not be submitted.') ; if (button) { button.disabled = false; button.textContent = 'SUBMIT MASTERCLASS APPLICATION' } }
    } else if (event.target.id === 'masterclass-review-form') {
      event.preventDefault()
      const button = event.target.querySelector('[type="submit"]')
      if (button.disabled) return
      button.disabled = true
      button.textContent = 'Saving…'
      try { await saveReview(event.target) } catch (error) { showMessage(error.message || 'The application update could not be saved.') } finally {
        const current = root.querySelector('#masterclass-review-form [type="submit"]')
        if (current) { current.disabled = false; current.textContent = 'Save Application Update' }
      }
    }
  })

  root.addEventListener('click', async event => {
    const target = event.target.closest('[data-action]')
    if (!target) return
    if (target.dataset.action === 'masterclass-withdraw') {
      const id = target.dataset.id
      if (!id || !window.confirm('Withdraw this Masterclass application? This cannot be undone in the parent portal.')) return
      target.disabled = true
      target.textContent = 'Withdrawing…'
      try {
        const { data, error } = await supabase.rpc('withdraw_masterclass_application', { p_application_id: id })
        if (error) throw error
        if (data !== true) throw new Error('This application can no longer be withdrawn. It may already be approved, paid or withdrawn.')
        root.innerHTML = await renderParentApplications()
        showMessage('Masterclass application withdrawn.')
      } catch (error) {
        target.disabled = false
        target.textContent = 'Withdraw application'
        showMessage(error.message || 'The application could not be withdrawn.')
      }
    } else if (target.dataset.action === 'masterclass-view') {
      selectedId = target.dataset.id
      await navigate('masterclass-applications')
    } else if (target.dataset.action === 'masterclass-list') {
      selectedId = null
      await navigate('masterclass-applications')
    } else if (target.dataset.action === 'masterclass-home') {
      selectedId = null
      await navigate('home')
    }
  })

  return { renderParentPage, renderParentApplications, renderAdminPage }
}
