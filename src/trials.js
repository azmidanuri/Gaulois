const AGE_GROUPS = ['U7', 'U8', 'U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16', 'U17']
const STATUS_OPTIONS = [
  ['new', 'New application'],
  ['contacted', 'Parent contacted'],
  ['confirmed', 'Trial confirmed'],
  ['successful', 'Successful'],
  ['cancelled', 'Cancelled'],
  ['unsuccessful', 'Unsuccessful']
]
const ATTENDANCE_OPTIONS = [
  ['pending', 'Not recorded'],
  ['attended', 'Attended'],
  ['no_show', 'Did not attend']
]

export function initTrialPortal({
  supabase,
  root,
  icon,
  esc,
  showMessage,
  getUser,
  canManage,
  navigate,
  rerender
}) {
  let applications = []
  let selectedApplicationId = null

  function sessionTime(ageGroup) {
    const age = Number(String(ageGroup || '').replace('U', ''))
    return age >= 7 && age <= 11 ? '17:00-18:30' : '18:30-20:00'
  }

  function readableTime(value) {
    return value === '17:00-18:30' ? '5:00 pm – 6:30 pm' : '6:30 pm – 8:00 pm'
  }

  function ageOptions(gender, selected = '') {
    return AGE_GROUPS
      .filter(group => gender !== 'Girls' || group !== 'U17')
      .map(group => `<option value="${group}" ${group === selected ? 'selected' : ''}>${group}</option>`)
      .join('')
  }

  function dayOptions(gender, selected = '') {
    const days = gender === 'Girls'
      ? ['Wednesday']
      : ['Tuesday', 'Thursday', 'Friday']
    return days.map(day => `<option value="${day}" ${day === selected ? 'selected' : ''}>${day}</option>`).join('')
  }

  function scheduleSummary(gender, ageGroup) {
    if (!gender || !ageGroup) return 'Select the player’s gender and age group to see the available session.'
    const days = gender === 'Girls' ? 'Wednesday' : 'Tuesday · Thursday · Friday'
    return `${days} · ${readableTime(sessionTime(ageGroup))}`
  }

  function renderPublicPage() {
    return `
      <main class="login-page trial-public-page">
        <section class="login-card trial-registration-card">
          <div class="login-brand">
            <img src="/gaulois-logo.png" class="login-logo" alt="Gaulois Aerion Academy">
            <h1>Gaulois Aerion Academy</h1>
            <p>FREE TRIAL REGISTRATION</p>
          </div>
          <div class="login-form-content trial-form-content">
            <button type="button" class="back-btn" data-action="trial-back">${icon('back', 17)} Back to Login</button>
            <span class="login-eyebrow">JOIN THE ACADEMY</span>
            <h2>Register for a Trial</h2>
            <p class="login-description">Complete the form and our team will contact you to confirm the session.</p>

            <section class="trial-schedule-panel">
              <h3>Available trial sessions</h3>
              <div class="trial-schedule-group">
                <strong>BOYS’ TRIALS</strong>
                <div class="trial-schedule-row"><b>U7–U11</b><span>Tue · Thu · Fri</span><b>5:00–6:30 pm</b></div>
                <div class="trial-schedule-row"><b>U12–U17</b><span>Tue · Thu · Fri</span><b>6:30–8:00 pm</b></div>
              </div>
              <div class="trial-schedule-group">
                <strong>GIRLS-ONLY TRIALS</strong>
                <div class="trial-schedule-row"><b>U7–U11</b><span>Wednesday</span><b>5:00–6:30 pm</b></div>
                <div class="trial-schedule-row"><b>U12–U16</b><span>Wednesday</span><b>6:30–8:00 pm</b></div>
              </div>
            </section>

            <form id="trial-registration-form">
              <h3 class="trial-form-heading">Player details</h3>
              <label for="trial-player-name">Player’s full name</label>
              <input id="trial-player-name" name="player_name" type="text" autocomplete="name" required maxlength="120" placeholder="Enter player's full name">

              <label for="trial-dob">Date of birth</label>
              <input id="trial-dob" name="date_of_birth" type="date" required max="${new Date().toISOString().slice(0, 10)}">

              <label for="trial-gender">Gender</label>
              <select id="trial-gender" name="gender" required>
                <option value="">Select gender</option>
                <option value="Boys">Boy</option>
                <option value="Girls">Girl</option>
              </select>

              <label for="trial-age-group">Age group</label>
              <select id="trial-age-group" name="age_group" required disabled>
                <option value="">Select gender first</option>
              </select>

              <label for="trial-day">Preferred trial day</label>
              <select id="trial-day" name="trial_day" required disabled>
                <option value="">Select gender first</option>
              </select>

              <div class="trial-session-preview" id="trial-session-preview" aria-live="polite">
                <span>YOUR TRIAL SESSION</span>
                <strong id="trial-session-summary">Select gender and age group to see the session.</strong>
              </div>

              <h3 class="trial-form-heading">Parent / guardian details</h3>
              <label for="trial-parent-name">Parent / guardian name</label>
              <input id="trial-parent-name" name="parent_name" type="text" required maxlength="120" placeholder="Enter parent or guardian name">

              <label for="trial-contact">Contact number</label>
              <input id="trial-contact" name="contact_number" type="tel" required maxlength="40" autocomplete="tel" placeholder="Enter contact number">

              <label for="trial-email">Email address</label>
              <input id="trial-email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="Enter email address">

              <h3 class="trial-form-heading">Football background</h3>
              <label for="trial-experience">Football experience</label>
              <select id="trial-experience" name="football_experience" required>
                <option value="">Select experience</option>
                <option value="No experience">No experience / beginner</option>
                <option value="Some experience">Some football experience</option>
                <option value="Currently playing">Currently playing for a club / academy</option>
              </select>

              <label for="trial-previous-club">Previous club / academy (if applicable)</label>
              <input id="trial-previous-club" name="previous_club" type="text" maxlength="160" placeholder="Enter previous club or academy">

              <label for="trial-additional">Additional information (optional)</label>
              <textarea id="trial-additional" name="additional_info" rows="3" maxlength="1500" placeholder="Anything else we should know?"></textarea>

              <label class="trial-consent">
                <input type="checkbox" id="trial-consent" name="guardian_consent" required>
                <span>I confirm that I am the parent / legal guardian and consent to Gaulois Aerion Academy contacting me about this trial registration.</span>
              </label>


              <section class="trial-waiver-section" aria-labelledby="trial-waiver-heading">
                <h3 class="trial-form-heading" id="trial-waiver-heading">Waiver: Disclaimer, Release &amp; Discharge</h3>
                <p class="trial-waiver-intro">Please read the full waiver in the box below before submitting your application.</p>
                <div class="trial-waiver-frame">
                  <div class="trial-waiver-scroll" tabindex="0" role="region" aria-label="Waiver terms. Scroll within this box to read all terms.">
                    <h4>WAIVER: DISCLAIMER, RELEASE &amp; DISCHARGE</h4>
                    <p>As the parent or legal guardian of the named participant, I acknowledge and agree to the following terms in consideration of Gaulois Aerion Academy enrolling my child in its activities:</p>
                    <p>Gaulois Aerion Academy, led by staff and volunteers, will not be held liable for any damages, losses, or injuries the participant may sustain.</p>
                    <p>I confirm that the participant is physically fit to engage in football training and matches. I accept all risks involved and will not hold Gaulois Aerion Academy, its staff, committee members, volunteers, and/or coaches responsible. The participant agrees to follow all rules and instructions given by the coaches or volunteers during activities.</p>
                    <p>Recognising that football involves physical contact, I understand and accept that Gaulois Aerion Academy, its coaches, committee members and volunteers are not liable for any injuries incurred during participation.</p>
                    <p>I release Gaulois Aerion Academy, its volunteers, committee members and coaches from any liability regarding property damage, loss, injuries, or death, whether or not resulting from negligence or recklessness on their part, occurring during ordinary activities.</p>
                    <p>I consent to the use and sharing of my personal information by Gaulois Aerion Academy for the purposes of managing and organizing events and activities, addressing inquiries, and obtaining feedback. I agree to be contacted via email and phone.</p>
                    <p>I grant permission for Gaulois Aerion Academy to capture photos and videos of the participant during training sessions and events for use on the academy’s website, social media, and other promotional materials.</p>
                  </div>
                  <div class="trial-waiver-scroll-hint"><span>Scroll inside this box to read the complete waiver</span>${icon('chevron', 15)}</div>
                </div>
                <label class="trial-waiver-acceptance" for="trial-waiver-accepted">
                  <input type="checkbox" id="trial-waiver-accepted" name="waiver_accepted" value="on" required>
                  <span>By checking this box, you agree that you have read and understood the above.</span>
                </label>
                <p class="trial-waiver-required-note">Required — you must accept the waiver before submitting your trial registration.</p>
              </section>

              <button type="submit" class="primary-btn" id="trial-submit-btn">Submit Trial Registration</button>
              <p class="trial-privacy-note">Your details will only be used by the academy to manage this trial enquiry.</p>
            </form>
          </div>
          <div class="login-footer">GAULOIS AERION ACADEMY</div>
        </section>
      </main>
    `
  }

  function confirmationPage(application) {
    return `
      <main class="login-page trial-public-page">
        <section class="login-card trial-registration-card">
          <div class="login-brand">
            <img src="/gaulois-logo.png" class="login-logo" alt="Gaulois Aerion Academy">
            <h1>Gaulois Aerion Academy</h1>
            <p>TRIAL REGISTRATION</p>
          </div>
          <div class="login-form-content trial-confirmation-content">
            <div class="trial-confirmation-icon">${icon('check', 34)}</div>
            <span class="login-eyebrow">APPLICATION RECEIVED</span>
            <h2>Thank You, ${esc(application.parent_name)}!</h2>
            <p class="login-description">We have received the trial registration for ${esc(application.player_name)}. Our academy team will contact you to confirm the arrangements.</p>
            <section class="trial-confirmation-summary">
              <h3>Trial registration summary</h3>
              <div><span>Player</span><strong>${esc(application.player_name)}</strong></div>
              <div><span>Session</span><strong>${esc(application.gender)} · ${esc(application.age_group)}</strong></div>
              <div><span>Day</span><strong>${esc(application.trial_day)}</strong></div>
              <div><span>Time</span><strong>${readableTime(application.session_time)}</strong></div>
              <div><span>Application status</span><strong class="trial-status-text">Pending confirmation</strong></div>
              <div><span>Waiver</span><strong>Accepted</strong></div>
            </section>
            <p class="trial-confirmation-note">Please wait for the academy to contact you before attending. Your registration is not yet a confirmed booking.</p>
            <button type="button" class="primary-btn" data-action="trial-return-login">Return to Login</button>
          </div>
          <div class="login-footer">GAULOIS AERION ACADEMY</div>
        </section>
      </main>
    `
  }

  function statusLabel(status) {
    return STATUS_OPTIONS.find(option => option[0] === status)?.[1] || status
  }

  function statusClass(status) {
    if (status === 'confirmed' || status === 'successful') return 'success'
    if (status === 'contacted') return 'info'
    if (status === 'cancelled' || status === 'unsuccessful') return 'danger'
    return 'warning'
  }

  function formatDate(value) {
    if (!value) return 'Not provided'
    const date = new Date(`${value}T00:00:00`)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })
  }

  async function renderAdminPage() {
    if (!canManage()) return '<main class="container"><div class="empty-state">You do not have permission to view trial applications.</div></main>'
    const { data, error } = await supabase
      .from('trial_applications')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) {
      console.error('Trial applications could not be loaded:', error)
      return `<main class="container">${'<button class="back-btn" data-action="home">'}${icon('back', 17)} Back to Home</button><div class="empty-state">Trial applications could not be loaded. Please check that the trial registration database migration has been applied. ${esc(error.message)}</div></main>`
    }
    applications = data || []
    const selected = applications.find(item => item.id === selectedApplicationId)
    const counts = {
      new: applications.filter(item => item.status === 'new').length,
      contacted: applications.filter(item => item.status === 'contacted').length,
      // Once a trialist has attended, they should move out of the
      // Confirmed summary count and be represented under Attended instead.
      confirmed: applications.filter(item => item.status === 'confirmed' && item.attendance !== 'attended').length,
      // Successful trialists remain in the records but no longer count as merely attended.
      attended: applications.filter(item => item.attendance === 'attended' && item.status !== 'successful').length,
      successful: applications.filter(item => item.status === 'successful').length
    }

    const list = applications.length
      ? applications.map(item => `
        <button type="button" class="trial-application-item" data-action="trial-view" data-id="${esc(item.id)}">
          <span class="trial-application-main">
            <strong>${esc(item.player_name)}</strong>
            <small>${esc(item.gender)} · ${esc(item.age_group)} · ${esc(item.trial_day)} · ${readableTime(item.session_time)}</small>
            <small>Parent: ${esc(item.parent_name)} · ${esc(item.contact_number)}</small>
          </span>
          <span class="trial-application-status trial-status-${statusClass(item.status)}">${esc(statusLabel(item.status))}</span>
        </button>
      `).join('')
      : '<div class="empty-state">No trial applications have been received yet.</div>'

    if (!selected) {
      return `
        <main class="container trial-admin-page">
          <button type="button" class="back-btn" data-action="trial-dashboard-back">${icon('back', 17)} Back to Dashboard</button>
          <div class="page-heading">
            <h2>Trial Applications</h2>
            <p class="muted">Review enquiries, contact parents and manage trial follow-ups.</p>
          </div>
          <section class="trial-admin-stats">
            <div><strong>${counts.new}</strong><span>New</span></div>
            <div><strong>${counts.contacted}</strong><span>Contacted</span></div>
            <div><strong>${counts.confirmed}</strong><span>Confirmed</span></div>
            <div><strong>${counts.attended}</strong><span>Attended</span></div>
            <div><strong>${counts.successful}</strong><span>Successful</span></div>
          </section>
          <div class="section-heading"><h3>All applications</h3><span class="muted">${applications.length} total</span></div>
          <section class="trial-application-list">${list}</section>
        </main>
      `
    }

    const emailMessage = `Dear ${selected.parent_name},

Thank you for registering ${selected.player_name} for a trial with Gaulois Aerion Academy.

Your requested session is ${selected.gender} ${selected.age_group}, ${selected.trial_day}, ${readableTime(selected.session_time)}.

Our academy team will be in touch with any further details. Please wait for confirmation before attending.

Regards,
Gaulois Aerion Academy`
    const whatsappMessage = `Hi ${selected.parent_name}, thank you for registering ${selected.player_name} for a trial with Gaulois Aerion Academy. Requested session: ${selected.gender} ${selected.age_group}, ${selected.trial_day}, ${readableTime(selected.session_time)}. Our team will confirm the arrangements with you shortly. Thank you!`

    return `
      <main class="container trial-admin-page">
        <button type="button" class="back-btn" data-action="trial-back-list">${icon('back', 17)} Back to Applications</button>
        <div class="page-heading">
          <h2>${esc(selected.player_name)}</h2>
          <p class="muted">Submitted ${formatDate((selected.created_at || '').slice(0, 10))}</p>
        </div>
        <section class="trial-detail-card">
          <h3>Player and session details</h3>
          <div class="trial-detail-grid">
            <div><span>Player</span><strong>${esc(selected.player_name)}</strong></div>
            <div><span>Date of birth</span><strong>${formatDate(selected.date_of_birth)}</strong></div>
            <div><span>Gender / age group</span><strong>${esc(selected.gender)} · ${esc(selected.age_group)}</strong></div>
            <div><span>Requested session</span><strong>${esc(selected.trial_day)} · ${readableTime(selected.session_time)}</strong></div>
            <div><span>Football experience</span><strong>${esc(selected.football_experience)}</strong></div>
            <div><span>Previous club / academy</span><strong>${esc(selected.previous_club || 'Not provided')}</strong></div>
          </div>
          <h3>Parent / guardian contact</h3>
          <div class="trial-detail-grid">
            <div><span>Parent / guardian</span><strong>${esc(selected.parent_name)}</strong></div>
            <div><span>Contact number</span><strong><a href="tel:${esc(selected.contact_number)}">${esc(selected.contact_number)}</a></strong></div>
            <div><span>Email</span><strong><a href="mailto:${esc(selected.email)}">${esc(selected.email)}</a></strong></div>
          </div>
          <div class="trial-detail-note"><span>Additional information</span><p>${esc(selected.additional_info || 'None provided')}</p></div>
          <div class="trial-detail-note">
            <span>Waiver acceptance</span>
            <p>${selected.waiver_accepted ? 'Accepted' : 'Not recorded'} · Version: ${esc(selected.waiver_version || 'Not recorded')}</p>
            <p>${selected.waiver_accepted_at ? 'Accepted on ' + esc(new Date(selected.waiver_accepted_at).toLocaleString('en-SG', { timeZone: 'Asia/Singapore', dateStyle: 'medium', timeStyle: 'short' })) + ' (Singapore time)' : 'No acceptance timestamp recorded'}</p>
          </div>
        </section>
        <form id="trial-review-form" class="trial-detail-card">
          <input type="hidden" name="id" value="${esc(selected.id)}">
          <h3>Application follow-up</h3>
          <label for="trial-review-status">Application status</label>
          <select id="trial-review-status" name="status">${STATUS_OPTIONS.map(([value, label]) => `<option value="${value}" ${selected.status === value ? 'selected' : ''}>${label}</option>`).join('')}</select>
          <label for="trial-review-attendance">Trial attendance</label>
          <select id="trial-review-attendance" name="attendance">${ATTENDANCE_OPTIONS.map(([value, label]) => `<option value="${value}" ${(selected.attendance || 'pending') === value ? 'selected' : ''}>${label}</option>`).join('')}</select>
          <label for="trial-staff-notes">Staff notes (internal)</label>
          <textarea id="trial-staff-notes" name="staff_notes" rows="3" maxlength="2000" placeholder="Record parent contact or arrangements">${esc(selected.staff_notes || '')}</textarea>
          <label for="trial-coach-feedback">Coach feedback</label>
          <textarea id="trial-coach-feedback" name="coach_feedback" rows="3" maxlength="2000" placeholder="Record coach observations after the trial">${esc(selected.coach_feedback || '')}</textarea>
          <button type="button" class="primary-btn" data-action="trial-save">Save Application Update</button>
          <p id="trial-save-feedback" class="trial-save-feedback" role="status" aria-live="polite"></p>
        </form>
        <section class="trial-detail-card trial-message-card">
          <h3>Parent follow-up messages</h3>
          <p class="muted">Copy a message, then send it manually by email or WhatsApp. The portal does not send messages automatically.</p>
          <button type="button" class="secondary-btn" data-action="trial-copy-email" data-id="${esc(selected.id)}">Copy email message</button>
          <button type="button" class="secondary-btn" data-action="trial-copy-whatsapp" data-id="${esc(selected.id)}">Copy WhatsApp message</button>
        </section>
        <section class="trial-detail-card">
          <h3>After the trial</h3>
          <p class="muted">Record attendance and coach feedback above, then copy a post-trial message for the parent. If the player is accepted, staff can contact the family with the academy's normal registration process.</p>
          <button type="button" class="secondary-btn" data-action="trial-copy-post-email" data-id="${esc(selected.id)}">Copy post-trial email</button>
          <button type="button" class="secondary-btn" data-action="trial-copy-post-whatsapp" data-id="${esc(selected.id)}">Copy post-trial WhatsApp</button>
        </section>
      </main>
    `
  }

  async function saveApplication(form) {
    const formData = new FormData(form)
    const id = formData.get('id')
    const update = {
      status: formData.get('status'),
      attendance: formData.get('attendance'),
      staff_notes: String(formData.get('staff_notes') || '').trim(),
      coach_feedback: String(formData.get('coach_feedback') || '').trim()
    }
    if (!id) throw new Error('The trial application could not be identified. Please reopen it and try again.')

    const { data, error } = await supabase
      .from('trial_applications')
      .update(update)
      .eq('id', id)
      .select('id, status, attendance, staff_notes, coach_feedback, updated_at')
      .single()

    if (error) {
      console.error('Trial application update failed:', {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code
      })
      const detail = [error.message, error.details, error.hint].filter(Boolean).join(' ')
      throw new Error(detail || 'The trial application could not be updated.')
    }

    // Require a returned row: Supabase may silently update zero rows when
    // row-level security filters the application out of the UPDATE.
    if (!data?.id) {
      throw new Error('Nothing was saved. The database did not return the updated trial application. Please check staff permissions and refresh the page.')
    }

    const fieldsToVerify = ['status', 'attendance', 'staff_notes', 'coach_feedback']
    const mismatch = fieldsToVerify.find(field =>
      String(data[field] ?? '') !== String(update[field] ?? '')
    )
    if (mismatch) {
      throw new Error(`The update was not confirmed for ${mismatch.replace('_', ' ')}. Please try again.`)
    }

    // Refresh this detail view directly so the selected application remains open.
    root.innerHTML = await renderAdminPage()
    const feedback = root.querySelector('#trial-save-feedback')
    if (feedback) {
      feedback.textContent = 'Saved successfully. The application status and feedback have been updated.'
      feedback.dataset.state = 'success'
    }
  }

  async function copyMessage(id, type) {
    const selected = applications.find(item => item.id === id)
    if (!selected) return
    const isPostTrial = type.startsWith('post-')
    const channel = type.endsWith('email') ? 'email' : 'whatsapp'
    if (isPostTrial && (!selected.attendance || selected.attendance === 'pending')) {
      showMessage('Please record the trial attendance before preparing a post-trial message.')
      return
    }
    const feedback = selected.coach_feedback
      ? `Coach feedback: ${selected.coach_feedback}`
      : 'The coach will share feedback and next steps with you.'
    const outcome = selected.attendance === 'attended'
      ? `Thank you for bringing ${selected.player_name} to the trial session. ${feedback} Our team will be in touch regarding the next steps.`
      : `We noticed ${selected.player_name} was unable to attend the trial session. Please contact Gaulois Aerion Academy if you would like to arrange another session.`
    const emailMessage = isPostTrial
      ? `Dear ${selected.parent_name},

${outcome}

Thank you for your interest in Gaulois Aerion Academy.

Regards,
Gaulois Aerion Academy`
      : `Dear ${selected.parent_name},

Thank you for registering ${selected.player_name} for a trial with Gaulois Aerion Academy.

Your requested session is ${selected.gender} ${selected.age_group}, ${selected.trial_day}, ${readableTime(selected.session_time)}.

Our academy team will be in touch with any further details. Please wait for confirmation before attending.

Regards,
Gaulois Aerion Academy`
    const whatsappMessage = isPostTrial
      ? `Hi ${selected.parent_name}, ${outcome} Thank you, Gaulois Aerion Academy.`
      : `Hi ${selected.parent_name}, thank you for registering ${selected.player_name} for a trial with Gaulois Aerion Academy. Requested session: ${selected.gender} ${selected.age_group}, ${selected.trial_day}, ${readableTime(selected.session_time)}. Our team will confirm the arrangements with you shortly. Thank you!`
    const message = channel === 'email' ? emailMessage : whatsappMessage
    try {
      await navigator.clipboard.writeText(message)
      const label = isPostTrial ? 'Post-trial' : 'Trial registration'
      showMessage(`${label} ${channel} message copied. You can now paste and send it to the parent.`)
    } catch (error) {
      showMessage('Could not copy the message. Please try again or copy it manually.')
    }
  }

  root.addEventListener('click', async event => {
    const target = event.target.closest('[data-action]')
    if (!target) return
    const action = target.dataset.action
    if (action === 'trial-register') {
      selectedApplicationId = null
      await navigate('trial-register')
    } else if (action === 'trial-back' || action === 'trial-return-login') {
      await navigate('login')
    } else if (action === 'trial-view') {
      selectedApplicationId = target.dataset.id
      await rerender()
    } else if (action === 'trial-save') {
      event.preventDefault()
      const form = root.querySelector('#trial-review-form')
      if (!form || target.disabled) return
      const originalText = target.textContent
      target.disabled = true
      target.textContent = 'Saving…'
      try {
        await saveApplication(form)
      } catch (error) {
        console.error('Trial application update failed:', error)
        const feedback = root.querySelector('#trial-save-feedback')
        if (feedback) {
          feedback.textContent = error.message || 'The trial application could not be updated.'
          feedback.dataset.state = 'error'
        }
      } finally {
        // The detail view may have been replaced after a successful save.
        const currentButton = root.querySelector('[data-action="trial-save"]')
        if (currentButton) {
          currentButton.disabled = false
          currentButton.textContent = originalText
        }
      }
    } else if (action === 'trial-back-list') {
      selectedApplicationId = null
      await rerender()
    } else if (action === 'trial-dashboard-back') {
      selectedApplicationId = null
      await navigate('home')
    } else if (action === 'trial-copy-email' || action === 'trial-copy-whatsapp') {
      await copyMessage(target.dataset.id, action === 'trial-copy-email' ? 'email' : 'whatsapp')
    } else if (action === 'trial-copy-post-email' || action === 'trial-copy-post-whatsapp') {
      await copyMessage(target.dataset.id, action === 'trial-copy-post-email' ? 'post-email' : 'post-whatsapp')
    }
  })

  root.addEventListener('change', event => {
    if (event.target.id !== 'trial-gender') return
    const gender = event.target.value
    const age = root.querySelector('#trial-age-group')
    const day = root.querySelector('#trial-day')
    const summary = root.querySelector('#trial-session-summary')
    age.innerHTML = gender
      ? '<option value="">Select age group</option>' + ageOptions(gender)
      : '<option value="">Select gender first</option>'
    day.innerHTML = gender
      ? '<option value="">Select preferred day</option>' + dayOptions(gender)
      : '<option value="">Select gender first</option>'
    age.disabled = !gender
    day.disabled = !gender
    if (summary) summary.textContent = scheduleSummary(gender, age.value)
  })

  root.addEventListener('change', event => {
    if (event.target.id !== 'trial-age-group') return
    const gender = root.querySelector('#trial-gender')?.value
    const summary = root.querySelector('#trial-session-summary')
    if (summary) summary.textContent = scheduleSummary(gender, event.target.value)
  })

  root.addEventListener('submit', async event => {
    if (event.target.id === 'trial-registration-form') {
      event.preventDefault()
      const form = event.target
      const submit = form.querySelector('#trial-submit-btn')
      const values = new FormData(form)
      const gender = values.get('gender')
      const ageGroup = values.get('age_group')
      const trialDay = values.get('trial_day')
      if (!gender || !ageGroup || !trialDay) {
        showMessage('Please select the player’s gender, age group and preferred trial day.')
        return
      }
      if (values.get('waiver_accepted') !== 'on') {
        showMessage('Please read and accept the waiver before submitting your trial registration.')
        return
      }
      if (gender === 'Girls' && ageGroup === 'U17') {
        showMessage('Girls’ trial sessions are available up to U16.')
        return
      }
      submit.disabled = true
      submit.textContent = 'Submitting…'
      const payload = {
        player_name: String(values.get('player_name') || '').trim(),
        date_of_birth: values.get('date_of_birth'),
        gender,
        age_group: ageGroup,
        trial_day: trialDay,
        session_time: sessionTime(ageGroup),
        parent_name: String(values.get('parent_name') || '').trim(),
        contact_number: String(values.get('contact_number') || '').trim(),
        email: String(values.get('email') || '').trim(),
        football_experience: values.get('football_experience'),
        previous_club: String(values.get('previous_club') || '').trim() || null,
        additional_info: String(values.get('additional_info') || '').trim() || null,
        guardian_consent: values.get('guardian_consent') === 'on',
        waiver_accepted: values.get('waiver_accepted') === 'on',
        waiver_accepted_at: new Date().toISOString(),
        waiver_version: '2026-12-08-v1'
      }
      const { error } = await supabase.from('trial_applications').insert(payload)
      if (error) {
        console.error('Trial registration failed:', error)
        showMessage(error.message || 'Your trial registration could not be submitted. Please try again.')
        submit.disabled = false
        submit.textContent = 'Submit Trial Registration'
        return
      }
      root.innerHTML = confirmationPage(payload)
    } else if (event.target.id === 'trial-review-form') {
      event.preventDefault()
      const form = event.target
      const submit = form.querySelector('button[type="submit"]')
      if (submit?.disabled) return
      const originalText = submit?.textContent || 'Save Application Update'
      if (submit) {
        submit.disabled = true
        submit.textContent = 'Saving…'
      }
      try {
        await saveApplication(form)
      } catch (error) {
        console.error('Trial application update failed:', error)
        const feedback = root.querySelector('#trial-save-feedback')
        if (feedback) {
          feedback.textContent = error.message || 'The trial application could not be updated.'
          feedback.dataset.state = 'error'
        }
      } finally {
        if (submit) {
          submit.disabled = false
          submit.textContent = originalText
        }
      }
    }
  })

  return {
    renderPublicPage,
    renderAdminPage
  }
}
