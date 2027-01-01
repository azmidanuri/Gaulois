import { createClient } from '@supabase/supabase-js'
import './style.css'
import './portal-features.css'
import { initTournamentPortal } from './tournament.js'
import './tournament.css'
import { initMediaPortal } from './media.js'
import { initNotificationCenter } from './notifications.js'
import './notifications.css'
import { initMessagingPortal } from './messaging.js'
import './messaging.css'
import { initLeagueStandings } from './league-standings.js'
import './league-standings.css'
import { initTrialPortal } from './trials.js'
import { initPlayerRegistration } from './player-registration.js'
import { initMasterclassPortal } from './masterclass.js'
import './masterclass.css'
import { initCalendarPortal } from './calendar.js'
import './calendar.css'
import { initPaymentPortal } from './payments.js'
import { DEFAULT_TRAINING_SESSIONS, renderTrainingSchedule, renderTrainingScheduleEditor, appendTrainingEditorRow, readTrainingEditor } from './training-schedule.js'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

const root = document.querySelector('#app')

const DEFAULT_TEAMS = ['U15', 'U12', 'U11', 'U10']
const POSITIONS = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward']

let user = null
let profile = null
let players = []
let linkedPlayers = []
let squadRosterPlayers = []
let teams = []
let sylTeamLinks = []
let currentPage = 'login'
let loginType = null
let selectedTeam = 'U12'
let selectedPlayer = null
let selectedManagementTeam = null
let isSigningUp = false
let fixtures = []
let sylCompetitions = []
let fixtureUpcomingSort = 'date-asc'
let fixtureResultsSort = 'date-desc'
let fixtureSearch = ''
let fixtureResultsPage = 1
const FIXTURE_RESULTS_PER_PAGE = 5
let editingFixtureId = null
let announcements = []
let squadSelections = []
let coachAccounts = []
let staffAccountTab = 'coaches'
let teamCoachAssignments = []
let coachAssignedTeamNames = new Set()
let trainingSessions = DEFAULT_TRAINING_SESSIONS.map(session => ({ ...session }))

const notificationCenter = initNotificationCenter({
  supabase,
  root,
  getUser: () => user,
  getProfile: () => profile,
  getPlayers: () => players,
  getLinkedPlayers: () => linkedPlayers,
  getTeams: () => teams,
  navigate: async page => {
    currentPage = page
    await render()
  }
})

const messagingPortal = initMessagingPortal({
  supabase,
  root,
  getUser: () => user,
  getProfile: () => profile,
  esc,
  icon,
  header,
  showMessage,
  refreshNotifications: () => notificationCenter.refresh(),
  navigate: async page => {
    currentPage = page
    await render()
  }
})

const trialPortal = initTrialPortal({
  supabase,
  root,
  icon,
  esc,
  showMessage,
  getUser: () => user,
  canManage,
  navigate: async page => {
    currentPage = page
    await render()
  },
  rerender: () => render()
})

const playerRegistrationPortal = initPlayerRegistration({
  supabase,
  root,
  navigate: async page => { currentPage = page; await render() },
  isAdmin,
  showMessage,
  renderTrainingSchedule: options => renderTrainingSchedule({ ...options, schedule: trainingSessions })
})

const masterclassPortal = initMasterclassPortal({
  supabase,
  root,
  getUser: () => user,
  getProfile: () => profile,
  navigate: async page => { currentPage = page; await render() },
  isAdmin,
  showMessage
})

const calendarPortal = initCalendarPortal({
  supabase,
  root,
  getUser: () => user,
  getProfile: () => profile,
  getTeams: () => teams,
  visiblePlayers,
  canManage,
  header,
  backButton,
  icon,
  esc,
  formatDate,
  formatTime,
  showMessage
})

const paymentPortal = initPaymentPortal({
  supabase,
  root,
  getUser: () => user,
  getProfile: () => profile,
  getPlayers: () => profile?.role === 'parent' ? linkedPlayers : players,
  header,
  backButton,
  esc,
  showMessage
})

// SVG ICONS

function icon(name, size = 22) {
  const icons = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    football: '<circle cx="12" cy="12" r="10"/><path d="m12 7 4 3-1.5 5h-5L8 10l4-3Z"/><path d="m12 7-1-5M16 10l5-1M14.5 15l2.5 5M9.5 15 7 20M8 10l-5-1"/>',
    megaphone: '<path d="m3 11 18-5v12L3 13v-2Z"/><path d="M11.6 15.4 14 22H9l-2-7M5 14v5"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H3v2a5 5 0 0 0 5 5M17 6h4v2a5 5 0 0 1-5 5"/>',
    credit: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3V9Z"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="m15 18-6-6 6-6M20 12H9"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8M10 12h4"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 7L2 7"/>'
  }

  return `
    <svg class="portal-icon portal-icon-${name}"
      xmlns="http://www.w3.org/2000/svg"
      width="${size}" height="${size}"
      viewBox="0 0 24 24"
      fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round"
      stroke-linejoin="round" aria-hidden="true">
      ${icons[name] || icons.user}
    </svg>
  `
}

// HELPERS

function displayClubName(value) {
  const name = String(value ?? '')
  return /^gaulois aerion$/i.test(name.trim()) ? 'Gaulois Aerion Academy' : name
}

function esc(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c])
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatDate(value) {
  if (!value) return 'Date not set'
  const d = new Date(`${value}T00:00:00`)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-SG', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}

function formatTime(value) {
  if (!value) return ''
  const [h, m] = value.split(':')
  const d = new Date()
  d.setHours(Number(h), Number(m))
  return d.toLocaleTimeString('en-SG', {
    hour: 'numeric',
    minute: '2-digit'
  })
}

function canManage() {
  return Boolean(profile && profile.role !== 'parent')
}

function isAdmin() {
  return profile?.role === 'admin'
}

function visiblePlayers() {
  if (profile?.role === 'parent') return linkedPlayers
  if (profile?.role === 'coach') {
    return players.filter(player => coachAssignedTeamNames.has(player.age_group))
  }
  return players
}

async function loadTrainingSchedule() {
  const { data, error } = await supabase
    .from('academy_training_schedule')
    .select('sessions')
    .eq('id', true)
    .maybeSingle()
  if (error) {
    console.warn('Training schedule table is not available yet:', error.message)
    return
  }
  if (Array.isArray(data?.sessions) && data.sessions.length) trainingSessions = data.sessions
}

async function saveTrainingSchedule(event) {
  event.preventDefault()
  if (!isAdmin()) throw new Error('Only administrators can edit the training schedule.')
  const sessions = readTrainingEditor(event.target)
  if (!sessions.length) throw new Error('Add at least one training session before saving.')
  const { error } = await supabase.from('academy_training_schedule').upsert({
    id: true,
    sessions,
    updated_at: new Date().toISOString(),
    updated_by: user.id
  }, { onConflict: 'id' })
  if (error) throw error
  trainingSessions = sessions
  showMessage('Training schedule saved and published to all dashboards.')
  await render()
}

function showMessage(message) {
  alert(message)
}

function backButton() {
  return `<button class="back-btn" data-action="home">${icon('back', 17)} Back to Home</button>`
}

function contactPage() {
  return `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Contact Gaulois Aerion Academy</h2>
        <p class="muted">Get in touch with the academy through our official channels.</p>
      </div>
      <section class="ga-contact-panel" aria-label="Academy contact options">
        <a class="ga-contact-option" href="https://www.instagram.com/gaulois_aerion/" target="_blank" rel="noopener noreferrer">
          <span class="ga-contact-option-icon instagram">${icon('instagram', 24)}</span>
          <span class="ga-contact-option-copy"><strong>Instagram</strong><small>@gaulois_aerion</small></span>
          <span class="ga-contact-option-arrow">${icon('arrow', 17)}</span>
        </a>
        <a class="ga-contact-option" href="mailto:hello@gauloisacademy.com">
          <span class="ga-contact-option-icon">${icon('mail', 24)}</span>
          <span class="ga-contact-option-copy"><strong>Email</strong><small>hello@gauloisacademy.com</small></span>
          <span class="ga-contact-option-arrow">${icon('arrow', 17)}</span>
        </a>
      </section>
    </main>
  `
}

function jerseyDisplay(player) {
  return player.jersey_number !== null &&
    player.jersey_number !== undefined &&
    String(player.jersey_number).trim() !== ''
    ? esc(player.jersey_number)
    : 'GA'
}

function activeTeams() {
  return teams.filter(t => t.is_active !== false)
}

function teamNames() {
  return activeTeams().map(t => t.name)
    .sort((a, b) => a.localeCompare(b, undefined, {
      numeric: true,
      sensitivity: 'base'
    }))
}

function teamOptions(selected = '') {
  const names = teamNames().length ? teamNames() : DEFAULT_TEAMS
  return names.map(t =>
    `<option value="${esc(t)}" ${t === selected ? 'selected' : ''}>${esc(t)}</option>`
  ).join('')
}

function dateIsPast(date) {
  return Boolean(date && date < today())
}

function teamPlayerCount(teamName) {
  return players.filter(p => p.age_group === teamName).length
}

function findTeam(name) {
  return teams.find(t => t.name === name)
}

function staffOnlyPage() {
  if (!canManage()) {
    currentPage = 'home'
    render()
    return true
  }
  return false
}

async function loadTeams() {
  const { data, error } = await supabase
    .from('teams')
    .select('*')
    .order('name')

  if (error) {
    console.error('Teams could not be loaded:', error.message)
    if (profile?.role === 'coach') {
      teams = []
      coachAssignedTeamNames = new Set()
      throw error
    }
    teams = DEFAULT_TEAMS.map((name, index) => ({
      id: `fallback-${index}`,
      name,
      coach_name: null,
      is_active: true
    }))
    return
  }

  teams = data || []
  coachAssignedTeamNames = new Set()

  if (profile?.role === 'coach') {
    const { data: assignments, error: assignmentError } = await supabase
      .from('team_coaches')
      .select('team_id')
      .eq('coach_user_id', user.id)

    if (assignmentError) {
      teams = []
      throw new Error('Your team assignments could not be loaded: ' + assignmentError.message)
    }

    const assignedIds = new Set((assignments || []).map(row => String(row.team_id)))
    teams = teams.filter(team => assignedIds.has(String(team.id)) && team.is_active !== false)
    coachAssignedTeamNames = new Set(teams.map(team => team.name))
  } else if (!teams.length) {
    teams = DEFAULT_TEAMS.map((name, index) => ({
      id: `fallback-${index}`,
      name,
      coach_name: null,
      is_active: true
    }))
  }
}

// AUTHENTICATION

function passwordChangePage() {
  root.innerHTML = `
    <main class="login-page">
      <section class="login-card">
        <div class="login-brand">
          <img src="/gaulois-logo.png" class="login-logo" alt="Gaulois Aerion Academy">
          <h1>Gaulois Aerion Academy</h1>
          <p>SECURE ACCOUNT SETUP</p>
        </div>
        <div class="login-form-content">
          <span class="login-eyebrow">FIRST LOGIN</span>
          <h2>Create Your Password</h2>
          <p class="login-description">Your temporary password must be replaced before you can access the academy portal.</p>
          <form id="change-password-form">
            <label>New Password</label>
            <input id="new-password" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters" required>
            <label>Confirm New Password</label>
            <input id="confirm-password" type="password" autocomplete="new-password" minlength="8" placeholder="Re-enter your new password" required>
            <button type="submit" class="primary-btn">Save New Password</button>
          </form>
          <button class="text-btn" data-action="logout">Logout</button>
        </div>
        <div class="login-footer">GAULOIS AERION ACADEMY</div>
        <div class="login-contact-footer" aria-label="Academy contact details">
          <a href="https://www.instagram.com/gaulois_aerion/" target="_blank" rel="noopener noreferrer" aria-label="Instagram @gaulois_aerion">
            <span class="login-contact-icon instagram-icon">${icon('instagram', 18)}</span>
            <span>@gaulois_aerion</span>
          </a>
          <a href="mailto:hello@gauloisacademy.com" aria-label="Email hello@gauloisacademy.com">
            <span class="login-contact-icon">${icon('mail', 18)}</span>
            <span>hello@gauloisacademy.com</span>
          </a>
        </div>
      </section>
    </main>
  `
}

function loginPage() {
  root.innerHTML = `
    <main class="login-page">
      <section class="login-card">
        <div class="login-brand">
          <img src="/gaulois-logo.png" class="login-logo" alt="Gaulois Aerion Academy">
          <h1>Gaulois Aerion Academy</h1>
          <p>ACADEMY PORTAL</p>
        </div>

        ${!loginType ? `
          <div class="login-choice-content">
            <span class="login-eyebrow">WELCOME</span>
            <h2>Choose your login</h2>
            <p class="login-description">Select your portal to continue</p>

            <div class="login-choice-grid">
              <button type="button" class="login-choice" data-action="choose-parent">
                <span class="login-choice-icon">${icon('users', 27)}</span>
                <strong>Parent/Player Login</strong>
                <small>Attendance, activities and player information</small>
                <span class="login-choice-arrow">${icon('arrow', 19)}</span>
              </button>

              <button type="button" class="login-choice" data-action="choose-staff">
                <span class="login-choice-icon">${icon('shield', 27)}</span>
                <strong>Staff Login</strong>
                <small>Manage teams, players and academy activities</small>
                <span class="login-choice-arrow">${icon('arrow', 19)}</span>
              </button>
            </div>

            <button type="button" class="trial-login-card" data-action="trial-register">
              <span class="trial-login-icon">${icon('calendar', 25)}</span>
              <span class="trial-login-copy">
                <strong>Free Trial Session</strong>
                <small>Register your child for a trial at Gaulois Aerion Academy</small>
              </span>
              <span class="trial-login-arrow">${icon('arrow', 19)}</span>
            </button>

            <button type="button" class="trial-login-card npr-login-card" data-action="new-player-register">
              <span class="trial-login-icon">${icon('users', 25)}</span>
              <span class="trial-login-copy"><strong>New Player Registration</strong><small>Register your child as a new academy player</small></span>
              <span class="trial-login-arrow">${icon('arrow', 19)}</span>
            </button>

            <p class="login-hint">Select a card to proceed to your login</p>
          </div>
        ` : `
          <div class="login-form-content">
            <button class="back-btn login-change-btn" data-action="change-login">
              ${icon('back', 17)} Change Login Type
            </button>

            <span class="login-eyebrow">PORTAL ACCESS</span>
            <h2>${loginType === 'parent' ? 'Parent/Player Login' : 'Staff Login'}</h2>
            <p class="login-description">Enter your account details to continue</p>

            <form id="login-form">
              ${isSigningUp ? `
                <label>Full Name</label>
                <input id="full-name" type="text" placeholder="Enter your full name" required>
              ` : ''}

              <label>Email Address</label>
              <input id="email" type="email" placeholder="Email address" required>

              <label>Password</label>
              <input id="password" type="password" placeholder="Password" required>

              <button type="submit" class="primary-btn">
                ${isSigningUp ? 'Create Account' : 'Login'}
              </button>
            </form>

            ${loginType === 'parent' ? `
              <button class="text-btn" data-action="toggle-signup">
                ${isSigningUp ? 'Already have an account? Login' : 'Create a parent account'}
              </button>
            ` : ''}
          </div>
        `}

        <div class="login-footer">GAULOIS AERION ACADEMY</div>
        <div class="login-contact-footer" aria-label="Academy contact details">
          <a href="https://www.instagram.com/gaulois_aerion/" target="_blank" rel="noopener noreferrer" aria-label="Instagram @gaulois_aerion">
            <span class="login-contact-icon instagram-icon">${icon('instagram', 18)}</span>
            <span>@gaulois_aerion</span>
          </a>
          <a href="mailto:hello@gauloisacademy.com" aria-label="Email hello@gauloisacademy.com">
            <span class="login-contact-icon">${icon('mail', 18)}</span>
            <span>hello@gauloisacademy.com</span>
          </a>
        </div>
      </section>
    </main>
  `
}

async function loadProfile() {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle()

  if (error) throw error

  // Parent accounts created while email verification is enabled may not
  // have a profiles row yet. Recover that row on their first verified login.
  if (!data) {
    const metadata = user.user_metadata || {}
    const isParentAccount = metadata.role === 'parent' || loginType === 'parent'

    if (!isParentAccount) {
      throw new Error('Your portal profile could not be found. Please contact an academy administrator.')
    }

    // Use a narrowly scoped SECURITY DEFINER RPC so RLS remains enabled
    // and the authenticated user can create only their own parent profile.
    const { error: createError } = await supabase.rpc('ensure_my_parent_profile')
    if (createError) throw createError

    const { data: createdProfile, error: reloadError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    if (reloadError) throw reloadError
    profile = createdProfile
    return
  }

  profile = data
}

async function loadPlayers() {
  const { data, error } = await supabase
    .from('players')
    .select('*')
    .order('name')

  if (error) throw error

  players = data || []

  if (profile.role === 'coach') {
    players = players.filter(player => coachAssignedTeamNames.has(player.age_group))
  }

  if (profile.role === 'parent') {
    const { data: links, error: linkError } = await supabase
      .from('parent_players')
      .select('player_id')
      .eq('parent_id', user.id)

    if (linkError) throw linkError

    const ids = (links || []).map(x => x.player_id)
    linkedPlayers = players.filter(p => ids.includes(p.id))
  } else {
    linkedPlayers = players
  }
}

async function refreshPortalData() {
  await loadTeams()
  await loadPlayers()
  if (!canManage()) {
    sylTeamLinks = []
  } else {
    const { data, error } = await supabase.from('academy_syl_team_links').select('team_id, syl_team_name, syl_age_group')
    if (error) {
      console.warn('SYL team links are unavailable until the team-link migration is applied:', error.message)
      sylTeamLinks = []
    } else {
      sylTeamLinks = data || []
    }
  }
}

async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error

  user = data.user
  await loadProfile()

  if (profile.is_active === false) {
    await supabase.auth.signOut()
    user = null
    profile = null
    throw new Error("This account's portal access has been deactivated. Please contact an academy administrator.")
  }

  if (loginType === 'staff' && profile.role === 'parent') {
    await supabase.auth.signOut()
    user = null
    profile = null
    throw new Error('This account does not have staff access.')
  }

  if (loginType === 'parent' && profile.role !== 'parent') {
    await supabase.auth.signOut()
    user = null
    profile = null
    throw new Error('Please use Staff Login for this account.')
  }

  if (profile.must_change_password) {
    currentPage = 'password-change'
    render()
    return
  }

  await refreshPortalData()
  currentPage = 'home'
  await render()
  await notificationCenter.onLogin()
  await messagingPortal.onLogin()
}

async function changeFirstLoginPassword(newPassword) {
  if (!user || !profile?.must_change_password) return

  const { error: passwordError } = await supabase.auth.updateUser({ password: newPassword })
  if (passwordError) throw passwordError

  // Clear the first-login flag through a narrowly scoped database function.
  // A normal client-side UPDATE can be silently filtered by profiles RLS,
  // leaving must_change_password=true and forcing the user through this page again.
  const { error: profileError } = await supabase.rpc('clear_my_password_change_flag')
  if (profileError) throw profileError

  await loadProfile()
  if (profile.must_change_password) {
    throw new Error('Your password was changed, but the first-login setup could not be completed. Please contact an administrator.')
  }
  await refreshPortalData()
  currentPage = 'home'
  await render()
  await notificationCenter.onLogin()
  await messagingPortal.onLogin()
  showMessage('Your password has been updated. Welcome to the Gaulois Aerion Academy Portal.')
}

async function createParentAccount(name, email, password) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: name,
        role: 'parent'
      }
    }
  })
  if (error) throw error
  if (!data.user) throw new Error('Account could not be created.')

  user = data.user

  if (!data.session) {
    showMessage('Account created. Please verify your email, then log in.')
    isSigningUp = false
    render()
    return
  }

  // If email confirmation is disabled, create/load the profile immediately.
  await loadProfile()
  await refreshPortalData()
  currentPage = 'home'
  await render()
  await notificationCenter.onLogin()
  await messagingPortal.onLogin()
}

async function logout() {
  notificationCenter.onLogout()
  await messagingPortal.onLogout()
  await supabase.auth.signOut()

  user = null
  profile = null
  players = []
  linkedPlayers = []
  squadRosterPlayers = []
  teams = []
  fixtures = []
  announcements = []
  squadSelections = []

  currentPage = 'login'
  loginType = null
  isSigningUp = false
  render()
}

// SHARED LAYOUT AND HOME

function header() {
  const role = profile?.role || 'parent'
  const navItems = role === 'admin'
    ? [
        ['home', 'Home', 'home'],
        ['teams', 'Teams', 'team-management'],
        ['trials', 'Trials', 'trial-applications'],
        ['calendar', 'Calendar', 'calendar'],
        ['more', 'More', 'staff-accounts']
      ]
    : role === 'coach'
      ? [
          ['home', 'Home', 'home'],
          ['teams', 'My Teams', 'profile'],
          ['attendance', 'Attendance', 'attendance'],
          ['trials', 'Trials', 'trial-applications'],
          ['calendar', 'Calendar', 'calendar']
        ]
      : [
          ['home', 'Home', 'home'],
          ['players', 'Players', 'profile'],
          ['attendance', 'Attendance', 'attendance'],
          ['fixtures', 'Fixtures', 'fixtures'],
          ['calendar', 'Calendar', 'calendar']
        ]
  return `
    <header class="topbar">
      <div class="brand">
        <img src="/gaulois-logo.png" class="portal-logo" alt="Gaulois Aerion Academy">
        <div>
          <div class="brand-name">Gaulois Aerion Academy</div>
          <small>${role === 'admin' ? 'Academy Administration' : role === 'coach' ? 'Coach Portal' : 'Parent & Player Portal'}</small>
        </div>
      </div>
      <div class="topbar-actions">
        ${notificationCenter.headerButton()}
        <button class="logout-btn" data-action="logout">Logout</button>
      </div>
    </header>
    <nav class="ga-bottom-nav" aria-label="Main navigation">
      ${navItems.map(([key, label, page]) => `
        <button type="button" class="ga-bottom-nav-item ${currentPage === page || (key === 'home' && currentPage === 'home') ? 'active' : ''}"
          data-action="${page === 'home' ? 'home' : 'page'}" ${page === 'home' ? '' : 'data-page="' + page + '"'}>
          <span class="ga-bottom-nav-icon">${key === 'home' ? icon('shield', 19) : key === 'teams' || key === 'players' ? icon('users', 19) : (key === 'attendance' || key === 'calendar') ? icon('calendar', 19) : key === 'fixtures' ? icon('trophy', 19) : key === 'trials' ? icon('clock', 19) : icon('plus', 19)}</span>
          <span>${label}</span>
        </button>
      `).join('')}
    </nav>
  `
}

function menuCard(title, iconName, page) {
  return `
    <article class="menu-card" role="button" tabindex="0"
      data-action="page" data-page="${page}">
      <span class="menu-icon">${icon(iconName, 25)}</span>
      <strong>${title}</strong>
      <small>Open section ${icon('arrow', 13)}</small>
    </article>
  `
}

function homePage() {
  const roster = visiblePlayers()
  const isParent = profile.role === 'parent'
  const isCoach = profile.role === 'coach'
  const roleLabel = isAdmin() ? 'ADMIN DASHBOARD' : isCoach ? 'COACH DASHBOARD' : 'PARENT DASHBOARD'
  const greeting = (profile.full_name || 'there').trim().split(/\s+/)[0]
  const names = (isParent
    ? [...new Set(roster.map(p => p.age_group).filter(Boolean))]
    : isCoach
      ? teamNames().filter(name => coachAssignedTeamNames.has(name))
      : teamNames()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
  const visibleTeams = names.map(name => findTeam(name) || { name, coach_name: null })
  const quickLinks = isAdmin()
    ? [
        ['Messages', 'mail', 'messages', 'Private conversations with parents and staff'],
        ['Academy Calendar', 'calendar', 'calendar', 'View training, matches and academy dates'],
        ['Attendance', 'calendar', 'attendance', 'Manage training and match availability'],
        ['Tournaments', 'calendar', 'tournaments', 'Create and manage academy tournaments'],
        ['New Player Registrations', 'users', 'new-player-registrations', 'Review new player enrolment applications'],
        ['Trial Applications', 'calendar', 'trial-applications', 'Review and follow up on trialists'],
        ['Masterclass Applications', 'football', 'masterclass-applications', 'Review standalone Masterclass registrations'], 
        ['Player Management', 'users', 'player-management', 'Update player records and profiles'],
        ['Player Profiles', 'users', 'profile', 'Browse player profiles'],
        ['Squad Management', 'users', 'squad-management', 'Manage squad records'],
        ['Matchday Squad', 'users', 'squads', 'Manage matchday selections'],
        ['Fixtures & Results', 'trophy', 'fixtures', 'Manage upcoming matches and results'],
        ['Academy Media', 'video', 'media', 'Browse photos and videos for all age groups'],
        ['Parent Management', 'users', 'parent-management', 'Link parent accounts to players'],
        ['Team Management', 'shield', 'team-management', 'Create teams and assign coaches'],
        ['Staff Accounts', 'user', 'staff-accounts', 'Manage academy staff access'],
        ['League Centre', 'trophy', 'league-standings', 'Competitions, tables and results'],
        ['Announcements', 'megaphone', 'announcements', 'Publish academy updates'],
        ['Payments', 'credit-card', 'payment', 'View payment information']
      ]
    : isCoach
      ? [
          ['Messages', 'mail', 'messages', 'Private conversations with parents and academy staff'],
          ['Academy Calendar', 'calendar', 'calendar', 'View training, matches and academy dates'],
          ['Attendance', 'calendar', 'attendance', 'Review team responses and activities'],
          ['Tournaments', 'calendar', 'tournaments', 'Create and manage academy tournaments'],
          ['Trial Applications', 'clock', 'trial-applications', 'View applications across all age groups'],
          ['Fixtures & Results', 'trophy', 'fixtures', 'Prepare for upcoming matches'],
          ['Matchday Squad', 'users', 'squads', 'Manage matchday selections'],
          ['Player Profiles', 'users', 'profile', 'Browse your assigned teams'],
          ['Player Management', 'users', 'player-management', 'Manage players in assigned teams'],
          ['Squad Management', 'users', 'squad-management', 'Manage squad records for assigned teams'],
          ['Announcements', 'megaphone', 'announcements', 'Read academy updates'],
          ['League Centre', 'trophy', 'league-standings', 'View competitions, tables and results'],
          ['Academy Media', 'video', 'media', 'Browse photos and videos for all age groups']
        ]
      : [
          ['Messages', 'mail', 'messages', 'Private messages with your coaches and academy administrators'],
          ['Academy Calendar', 'calendar', 'calendar', 'View training, matches and academy dates'],
          ['Attendance', 'calendar', 'attendance', 'Respond to upcoming activities'],
          ['Fixtures & Results', 'trophy', 'fixtures', 'See upcoming matches and results'],
          ['Tournaments', 'calendar', 'tournaments', 'Confirm player availability'],
          ['Announcements', 'megaphone', 'announcements', 'Read academy updates'],
          ['League Centre', 'trophy', 'league-standings', 'View SYL competitions, tables and results'],
          ['Player Profiles', 'users', 'profile', 'View your linked player profiles'],
          ['Academy Media', 'video', 'media', 'Browse photos and videos for all age groups'],
          ['Payments', 'credit-card', 'payment', 'View payment information for your linked players'],
          ['Contact', 'mail', 'contact', 'Contact Gaulois Aerion Academy']
        ]
  const metricCards = isAdmin()
    ? [
        ['Teams', visibleTeams.length, 'Active academy teams', 'team-management'],
        ['Players', players.length, 'Registered players', 'player-management'],
        ['Trials', 'All', 'Applications awaiting review', 'trial-applications']
      ]
    : isCoach
      ? [
          ['My Teams', visibleTeams.length, 'Assigned age groups', 'profile'],
          ['Players', roster.length, 'Players in assigned teams', 'profile'],
          ['Trials', 'All', 'Applications across age groups', 'trial-applications']
        ]
      : [
          ['My Players', linkedPlayers.length, 'Linked player profiles', 'profile'],
          ['My Teams', names.length, 'Teams represented by your players', 'profile'],
          ['Updates', 'New', 'Announcements and notifications', 'announcements']
        ]
  return `
    ${header()}
    <main class="container ga-dashboard">
      <section class="ga-dashboard-welcome">
        <div>
          <span class="ga-dashboard-eyebrow">${roleLabel}</span>
          <h1>Welcome back, ${esc(greeting)}</h1>
          <p>${isAdmin() ? 'Your academy overview and management shortcuts.' : isCoach ? 'Your teams, player groups and coaching tasks.' : 'Your players, upcoming activities and academy updates.'}</p>
        </div>
        <div class="ga-dashboard-mark">${icon(isAdmin() ? 'shield' : isCoach ? 'football' : 'users', 27)}</div>
      </section>

      ${renderTrainingSchedule({ collapsible: true, open: false, schedule: trainingSessions })}
      ${isParent ? `<section class="masterclass-dashboard-card"><div class="masterclass-dashboard-copy"><span class="ga-dashboard-eyebrow">WEDNESDAYS · 4:00–5:00PM</span><h2>Sign Up for Masterclass</h2><p>Choose Outfield Player or Goalkeeper (GK). SGD $30 per player.</p></div><div class="masterclass-dashboard-actions"><button type="button" class="primary-btn" data-action="page" data-page="masterclass-register">Register for Masterclass</button><button type="button" class="secondary-btn" data-action="page" data-page="masterclass-my-applications">My Masterclass Applications</button></div></section>` : ''}
      ${isAdmin() ? renderTrainingScheduleEditor(trainingSessions) : ''}\n\n      <section class="ga-dashboard-metrics" aria-label="Dashboard summary">
        ${metricCards.map(([label, value, detail, page]) => `
          <button class="ga-metric-card" type="button" data-action="page" data-page="${page}">
            <span>${label}</span><strong>${value}</strong><small>${detail}</small>
          </button>
        `).join('')}
      </section>

      ${isCoach ? `
        <section class="ga-dashboard-note">
          <span class="ga-note-icon">${icon('shield', 18)}</span>
          <p><strong>Trial applications:</strong> You can view applications for every age group. Team and player management remains limited to your assigned teams.</p>
        </section>
      ` : ''}

      <section class="ga-dashboard-section">
        <div class="ga-dashboard-section-heading">
          <div><span class="ga-dashboard-eyebrow">GET STARTED</span><h2>Quick access</h2></div>
          <span>${quickLinks.length} sections</span>
        </div>
        <div class="ga-dashboard-shortcuts">
          ${quickLinks.map(([title, iconName, page, description]) => `
            <button class="ga-shortcut-card" type="button" data-action="page" data-page="${page}">
              <span class="ga-shortcut-icon">${icon(iconName, 21)}</span>
              <span class="ga-shortcut-copy"><strong>${title}</strong><small>${description}</small></span>
              <span class="ga-shortcut-arrow">${icon('arrow', 16)}</span>
            </button>
          `).join('')}
        </div>
      </section>

      <section class="ga-dashboard-section ga-teams-section">
        <div class="ga-dashboard-section-heading">
          <div><span class="ga-dashboard-eyebrow">${isParent || isCoach ? 'YOUR SQUADS' : 'ACADEMY OVERVIEW'}</span><h2>${isParent || isCoach ? 'My Teams' : 'Academy Teams'}</h2></div>
          <span>${visibleTeams.length} teams</span>
        </div>
        <div class="ga-dashboard-team-grid">
          ${visibleTeams.map(team => {
            const count = roster.filter(p => p.age_group === team.name).length
            return `
              <button class="ga-dashboard-team-card" type="button" data-action="team" data-team="${esc(team.name)}">
                <span class="ga-team-card-icon">${icon('football', 22)}</span>
                <span class="ga-team-card-copy"><strong>${esc(team.name)}</strong><small>${count} ${count === 1 ? 'player' : 'players'}${team.coach_name && isAdmin() ? ' · ' + esc(team.coach_name) : ''}</small></span>
                <span class="ga-shortcut-arrow">${icon('arrow', 15)}</span>
              </button>
            `
          }).join('') || '<div class="empty-state">No teams available.</div>'}
        </div>
      </section>
    </main>
  `
}
// ROSTER AND PLAYER PROFILES

function rosterPage() {
  const roster = visiblePlayers()
    .filter(p => p.age_group === selectedTeam)
    .sort((a, b) => a.name.localeCompare(b.name))

  return `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>${esc(selectedTeam)} Full Roster</h2>
        <p class="muted">${roster.length} registered players</p>
      </div>

      <section class="roster-list">
        ${roster.length ? roster.map(p => `
          <article class="player-card">
            <div class="player-number">${jerseyDisplay(p)}</div>
            <div class="player-info">
              <strong>${esc(p.name)}</strong>
              <small>${esc(p.position || 'Position not assigned')}</small>
            </div>
            <button class="view-btn" data-action="player" data-player="${p.id}">
              View ${icon('arrow', 14)}
            </button>
          </article>
        `).join('') : '<div class="empty-state">No players in this team.</div>'}
      </section>
    </main>
  `
}

function profilePage() {
  const roster = visiblePlayers()
  const names = profile.role === 'parent'
    ? [...new Set(roster.map(p => p.age_group).filter(Boolean))]
    : teamNames()

  return `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Player Profiles</h2>
        <p class="muted">Browse players by team. Tap a team to expand its roster.</p>
      </div>

      <section class="profile-team-groups">
        ${names.map(team => {
          const group = roster.filter(p => p.age_group === team)
            .sort((a, b) => a.name.localeCompare(b.name))

          return `
            <details class="profile-team-section">
              <summary class="profile-team-heading">
                <div class="profile-team-title">
                  <h3>${esc(team)} TEAM</h3>
                  <small>Gaulois Aerion Academy</small>
                </div>
                <div class="profile-team-right">
                  <span class="profile-team-count">${group.length} PLAYERS</span>
                  <span class="profile-chevron">${icon('chevron', 19)}</span>
                </div>
              </summary>

              <div class="profile-team-content">
                <div class="roster-list">
                  ${group.map(p => `
                    <article class="player-card">
                      <div class="player-number">${jerseyDisplay(p)}</div>
                      <div class="player-info">
                        <strong>${esc(p.name)}</strong>
                        <small>${esc(p.position || 'Position not assigned')}</small>
                      </div>
                      <button class="view-btn" data-action="player" data-player="${p.id}">
                        View ${icon('arrow', 14)}
                      </button>
                    </article>
                  `).join('') || '<div class="empty-state">No players registered yet.</div>'}
                </div>
              </div>
            </details>
          `
        }).join('')}
      </section>
    </main>
  `
}

function playerPage() {
  const p = visiblePlayers().find(x => String(x.id) === String(selectedPlayer))
  if (!p) return homePage()

  return `
    ${header()}
    <main class="container">
      <button class="back-btn" data-action="profile-back">${icon('back', 17)} Back to Profiles</button>

      <section class="player-profile">
        <div class="player-profile-banner">
          <div class="football-avatar">${icon('football', 34)}</div>
          <h2>${esc(p.name)}</h2>
          <span class="team-badge">${esc(p.age_group || 'Academy')}</span>
        </div>

        <div class="player-profile-content">
          <h3>Player Information</h3>

          <div class="profile-field">
            <label>Full Name</label>
            <div>${esc(p.name)}</div>
          </div>

          <div class="profile-field">
            <label>Team</label>
            <div>${esc(p.age_group || '-')}</div>
          </div>

          <div class="profile-field">
            <label>Date of Birth</label>
            <div>${esc(p.date_of_birth || '-')}</div>
          </div>

          <div class="profile-field">
            <label>Jersey Number</label>
            ${canManage()
              ? `<input id="jersey-number" type="number" min="1" max="99" value="${esc(p.jersey_number ?? '')}" placeholder="Enter jersey number">`
              : `<div>${p.jersey_number ?? 'Unassigned'}</div>`}
          </div>

          <div class="profile-field">
            <label>Position</label>
            ${canManage()
              ? `<select id="player-position">
                  <option value="">Select position</option>
                  ${POSITIONS.map(pos => `<option value="${pos}" ${p.position === pos ? 'selected' : ''}>${pos}</option>`).join('')}
                </select>`
              : `<div>${esc(p.position || 'Not assigned')}</div>`}
          </div>

          ${canManage() ? '<button class="primary-btn" data-action="save-player">Save Changes</button>' : ''}
        </div>
      </section>
    </main>
  `
}

async function savePlayerProfile() {
  if (!canManage()) return

  const raw = document.querySelector('#jersey-number')?.value.trim()
  const position = document.querySelector('#player-position')?.value
  const jersey = raw ? Number(raw) : null

  if (raw && (!Number.isInteger(jersey) || jersey < 1 || jersey > 99)) {
    return showMessage('Jersey number must be between 1 and 99.')
  }

  const { error } = await supabase.from('players')
    .update({ jersey_number: jersey, position: position || null })
    .eq('id', selectedPlayer)

  if (error) return showMessage('Unable to update player: ' + error.message)

  await loadPlayers()
  showMessage('Player profile updated successfully.')
  render()
}

// TEAM MANAGEMENT

function teamCoachAssignmentLabel(teamId) {
  const assignment = teamCoachAssignments.find(row => String(row.team_id) === String(teamId))
  const coach = coachAccounts.find(account => account.id === assignment?.coach_user_id)
  return coach ? (coach.full_name || coach.email || 'Coach') : 'Not linked to a coach account'
}

async function teamManagementPage() {
  if (!isAdmin()) {
    currentPage = 'home'
    render()
    return ''
  }

  coachAccounts = []
  if (isAdmin()) {
    const { data, error } = await supabase.functions.invoke('create-staff-user', {
      body: { action: 'list_coaches' }
    })
    if (error) throw new Error(error.message || 'Coach accounts could not be loaded.')
    if (data?.error) throw new Error(data.error)
    coachAccounts = (data?.accounts || []).filter(account => account.is_active !== false)
    const { data: assignments, error: assignmentError } = await supabase
      .from('team_coaches')
      .select('team_id,coach_user_id')
    if (assignmentError) throw new Error(assignmentError.message || 'Team coach assignments could not be loaded.')
    teamCoachAssignments = assignments || []
  }

  const active = teams.filter(t => t.is_active !== false)
  const archived = teams.filter(t => t.is_active === false)

  return `
    ${header()}
    <main class="container">
      ${backButton()}

      <div class="page-heading">
        <h2>Team Management</h2>
        <p class="muted">Create teams, assign coaches and manage academy age groups.</p>
      </div>

      <section class="management-panel">
        <h3>${icon('plus', 19)} Add New Team</h3>
        <form id="create-team-form" class="portal-form-grid">
          <div>
            <label>Team Name</label>
            <input id="new-team-name" placeholder="e.g. U13" required maxlength="30">
          </div>
          <div>
            <label>Coach Name</label>
            <input id="new-team-coach" placeholder="Coach name">
          </div>
          <div class="form-span">
            <button type="submit" class="primary-btn">Create Team</button>
          </div>
        </form>
      </section>

      <div class="section-heading">
        <h3>Active Teams</h3>
        <span class="muted">${active.length} teams</span>
      </div>

      <div class="management-list">
        ${active.map(team => `
          <article class="management-item">
            <div class="management-item-icon">${icon('football', 23)}</div>
            <div class="management-item-info">
              <strong>${esc(team.name)}</strong>
              <small>${teamPlayerCount(team.name)} players · Coach: ${esc(team.coach_name || 'Not assigned')}</small>
              ${(() => { const link = sylTeamLinks.find(item => String(item.team_id) === String(team.id)); return link ? '<small class="muted">League Centre: ' + esc(link.syl_team_name) + ' (' + esc(link.syl_age_group) + ')</small>' : (isAdmin() ? '<small class="muted">League Centre: Not linked</small>' : ''); })()}
              ${isAdmin() ? '<button class="secondary-btn" data-action="link-syl-team" data-id="' + team.id + '">Link SYL Team</button><small class="muted">Coach account: ' + esc(teamCoachAssignmentLabel(team.id)) + '</small><button class="secondary-btn" data-action="assign-team-coach" data-id="' + team.id + '">Assign Coach Account</button>' : ''}
            </div>
            <div class="management-actions">
              <button class="view-btn" data-action="edit-team" data-id="${team.id}">${icon('edit', 15)} Edit</button>
              <button class="delete-btn" data-action="archive-team" data-id="${team.id}" data-name="${esc(team.name)}">Archive</button>
            </div>
          </article>
        `).join('') || '<div class="empty-state">No active teams.</div>'}
      </div>

      ${archived.length ? `
        <section class="activity-section">
          <div class="section-heading"><h3>Archived Teams</h3></div>
          <div class="management-list">
            ${archived.map(team => `
              <article class="management-item archived-item">
                <div class="management-item-icon">${icon('archive', 22)}</div>
                <div class="management-item-info">
                  <strong>${esc(team.name)}</strong>
                  <small>${teamPlayerCount(team.name)} players · Archived</small>
                </div>
                <button class="view-btn" data-action="restore-team" data-id="${team.id}">Restore</button>
              </article>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </main>
  `
}

async function createTeam(event) {
  event.preventDefault()
  if (!isAdmin()) return

  const name = document.querySelector('#new-team-name').value.trim().toUpperCase()
  const coach_name = document.querySelector('#new-team-coach').value.trim() || null

  if (!name) return showMessage('Enter a team name.')
  if (teams.some(t => t.name.toLowerCase() === name.toLowerCase())) {
    return showMessage('A team with this name already exists.')
  }

  const { error } = await supabase.from('teams').insert({
    name,
    coach_name,
    is_active: true
  })

  if (error) return showMessage('Unable to create team: ' + error.message)

  await loadTeams()
  showMessage(`${name} team created.`)
  render()
}

async function assignTeamCoach(id) {
  if (!isAdmin()) return showMessage('Only administrators can assign coaches to teams.')

  const team = teams.find(item => String(item.id) === String(id))
  if (!team) return showMessage('Team not found.')

  const currentAssignment = teamCoachAssignments.find(row => String(row.team_id) === String(id))
  const currentCoach = coachAccounts.find(account => account.id === currentAssignment?.coach_user_id)
  const choices = coachAccounts.length
    ? coachAccounts.map(account => (account.full_name || 'Coach') + ' — ' + account.email).join('\n')
    : 'No active coach accounts are available.'
  const email = prompt(
    'Enter the email address of the coach to assign. Leave blank to unlink the coach.\n\nAvailable coaches:\n' + choices,
    currentCoach?.email || ''
  )
  if (email === null) return

  const coach = email.trim()
    ? coachAccounts.find(account => String(account.email || '').toLowerCase() === email.trim().toLowerCase())
    : null
  if (email.trim() && !coach) return showMessage('No active coach account matches that email address.')

  if (coach) {
    const { error } = await supabase.from('team_coaches').upsert({
      team_id: id,
      coach_user_id: coach.id
    }, { onConflict: 'team_id' })
    if (error) return showMessage('Unable to assign coach: ' + error.message)

    const { error: nameError } = await supabase.from('teams')
      .update({ coach_name: coach.full_name || coach.email })
      .eq('id', id)
    if (nameError) return showMessage('Coach account linked, but the displayed coach name could not be updated: ' + nameError.message)
  } else {
    const { error } = await supabase.from('team_coaches').delete().eq('team_id', id)
    if (error) return showMessage('Unable to unlink coach: ' + error.message)

    const { error: nameError } = await supabase.from('teams')
      .update({ coach_name: null })
      .eq('id', id)
    if (nameError) return showMessage('Coach account unlinked, but the displayed coach name could not be cleared: ' + nameError.message)
  }

  showMessage(coach ? coach.full_name + ' assigned to ' + team.name + '.' : 'Coach account unlinked from ' + team.name + '.')
  await render()
}

async function linkSylTeam(id) {
  if (!isAdmin()) return
  const team = teams.find(item => String(item.id) === String(id))
  if (!team) return showMessage('Team not found.')
  const current = sylTeamLinks.find(item => String(item.team_id) === String(id))
  const sylName = prompt('Exact team name as it appears in League Centre / SYL standings:', current?.syl_team_name || '')
  if (sylName === null) return
  if (!sylName.trim()) {
    const { error } = await supabase.from('academy_syl_team_links').delete().eq('team_id', id)
    if (error) return showMessage('Unable to remove SYL team link: ' + error.message)
    sylTeamLinks = sylTeamLinks.filter(item => String(item.team_id) !== String(id))
    showMessage('SYL team link removed from ' + team.name + '.')
    return render()
  }
  const sylAgeGroup = sylAgeGroupForTeamName(team.name)
  const { error } = await supabase.from('academy_syl_team_links').upsert({
    team_id: id,
    syl_team_name: sylName.trim(),
    syl_age_group: sylAgeGroup
  }, { onConflict: 'team_id' })
  if (error) return showMessage('Unable to save SYL team link: ' + error.message)
  await refreshPortalData()
  showMessage(team.name + ' is now linked to ' + sylName.trim() + ' in League Centre.')
  await render()
}

async function editTeam(id) {
  if (!isAdmin()) return

  const team = teams.find(t => String(t.id) === String(id))
  if (!team) return showMessage('Team not found.')

  const newName = prompt('Team name:', team.name)
  if (newName === null) return

  const name = newName.trim().toUpperCase()
  if (!name) return showMessage('Team name cannot be empty.')

  if (teams.some(t => t.id !== team.id && t.name.toLowerCase() === name.toLowerCase())) {
    return showMessage('A team with this name already exists.')
  }

  const coach = prompt('Coach name:', team.coach_name || '')
  if (coach === null) return

  const oldName = team.name

  const { error } = await supabase.from('teams')
    .update({ name, coach_name: coach.trim() || null })
    .eq('id', id)

  if (error) return showMessage('Unable to update team: ' + error.message)

  if (oldName !== name) {
    const tables = ['players', 'activities', 'fixtures', 'announcements']

    for (const table of tables) {
      const { error: updateError } = await supabase
        .from(table)
        .update({ age_group: name })
        .eq('age_group', oldName)

      if (updateError) {
        showMessage(`Team renamed, but ${table} could not be updated: ${updateError.message}`)
      }
    }

    if (selectedTeam === oldName) selectedTeam = name
  }

  await refreshPortalData()
  showMessage('Team updated.')
  render()
}

async function archiveTeam(id, name) {
  if (!isAdmin()) return
  if (teamPlayerCount(name) > 0) {
    return showMessage('Move all players out of this team before archiving it.')
  }

  if (!confirm(`Archive ${name}? It will no longer appear in active team selections.`)) return

  const { error } = await supabase.from('teams')
    .update({ is_active: false })
    .eq('id', id)

  if (error) return showMessage('Unable to archive team: ' + error.message)

  await loadTeams()
  showMessage(`${name} archived.`)
  render()
}

async function restoreTeam(id) {
  if (!isAdmin()) return

  const { error } = await supabase.from('teams')
    .update({ is_active: true })
    .eq('id', id)

  if (error) return showMessage('Unable to restore team: ' + error.message)

  await loadTeams()
  showMessage('Team restored.')
  render()
}

// PLAYER MANAGEMENT

function playerManagementPage() {
  if (staffOnlyPage()) return ''

  const active = activeTeams()
  const teamGroupNames = [
    ...new Set([
      ...active.map(team => team.name),
      ...players.map(player => player.age_group).filter(Boolean)
    ])
  ].sort((a, b) => a.localeCompare(b))

  const sortedPlayers = players.slice().sort((a, b) =>
    a.name.localeCompare(b.name)
  )

  const unassignedPlayers = sortedPlayers.filter(player =>
    !player.age_group
  )

  return `
    ${header()}
    <main class="container">
      ${backButton()}

      <div class="page-heading">
        <h2>Player Management</h2>
        <p class="muted">Register new players and maintain player records.</p>
      </div>

      <section class="management-panel">
        <h3>${icon('plus', 19)} Register New Player</h3>

        <form id="create-player-form" class="portal-form-grid">
          <div class="form-span">
            <label>Player Full Name</label>
            <input id="new-player-name" required placeholder="Enter player's full name">
          </div>

          <div>
            <label>Team</label>
            <select id="new-player-team" required>${teamOptions('U12')}</select>
          </div>

          <div>
            <label>Date of Birth</label>
            <input id="new-player-dob" type="date">
          </div>

          <div>
            <label>Jersey Number</label>
            <input id="new-player-jersey" type="number" min="1" max="99" placeholder="Optional">
          </div>

          <div>
            <label>Position</label>
            <select id="new-player-position">
              <option value="">Select position</option>
              ${POSITIONS.map(p => `<option value="${p}">${p}</option>`).join('')}
            </select>
          </div>

          <div class="form-span">
            <button type="submit" class="primary-btn">Register Player</button>
          </div>
        </form>
      </section>

      <div class="section-heading">
        <h3>Registered Players</h3>
        <span class="muted">${players.length} players</span>
      </div>

      <section class="player-management-groups">
        ${teamGroupNames.map(teamName => {
          const group = sortedPlayers.filter(player =>
            player.age_group === teamName
          )

          return `
            <details class="profile-team-section player-management-team">
              <summary class="profile-team-heading">
                <div class="profile-team-title">
                  <h3>${esc(teamName)} TEAM</h3>
                  <small>Gaulois Aerion Academy</small>
                </div>
                <div class="profile-team-right">
                  <span class="profile-team-count">
                    ${group.length} ${group.length === 1 ? 'PLAYER' : 'PLAYERS'}
                  </span>
                  <span class="profile-chevron">${icon('chevron', 19)}</span>
                </div>
              </summary>

              <div class="profile-team-content">
                <div class="management-list">
                  ${group.map(p => `
                    <article class="management-item">
                      <div class="player-number">${jerseyDisplay(p)}</div>
                      <div class="management-item-info">
                        <strong>${esc(p.name)}</strong>
                        <small>
                          ${esc(p.position || 'Position not assigned')}
                          ${p.date_of_birth ? ' · DOB: ' + esc(p.date_of_birth) : ''}
                        </small>
                      </div>
                      <div class="management-actions">
                        <button class="view-btn" data-action="edit-player" data-id="${p.id}">
                          ${icon('edit', 15)} Edit
                        </button>
                        <button class="delete-btn" data-action="delete-player"
                          data-id="${p.id}" data-name="${esc(p.name)}">
                          ${icon('trash', 15)} Remove
                        </button>
                      </div>
                    </article>
                  `).join('')}
                </div>
              </div>
            </details>
          `
        }).join('')}

        ${unassignedPlayers.length ? `
          <details class="profile-team-section player-management-team">
            <summary class="profile-team-heading">
              <div class="profile-team-title">
                <h3>NO TEAM ASSIGNED</h3>
                <small>Players awaiting team allocation</small>
              </div>
              <div class="profile-team-right">
                <span class="profile-team-count">
                  ${unassignedPlayers.length}
                  ${unassignedPlayers.length === 1 ? 'PLAYER' : 'PLAYERS'}
                </span>
                <span class="profile-chevron">${icon('chevron', 19)}</span>
              </div>
            </summary>

            <div class="profile-team-content">
              <div class="management-list">
                ${unassignedPlayers.map(p => `
                  <article class="management-item">
                    <div class="player-number">${jerseyDisplay(p)}</div>
                    <div class="management-item-info">
                      <strong>${esc(p.name)}</strong>
                      <small>
                        ${esc(p.position || 'Position not assigned')}
                        ${p.date_of_birth ? ' · DOB: ' + esc(p.date_of_birth) : ''}
                      </small>
                    </div>
                    <div class="management-actions">
                      <button class="view-btn" data-action="edit-player" data-id="${p.id}">
                        ${icon('edit', 15)} Edit
                      </button>
                      <button class="delete-btn" data-action="delete-player"
                        data-id="${p.id}" data-name="${esc(p.name)}">
                        ${icon('trash', 15)} Remove
                      </button>
                    </div>
                  </article>
                `).join('')}
              </div>
            </div>
          </details>
        ` : ''}

        ${players.length === 0 ? `
          <div class="empty-state">No players registered yet.</div>
        ` : ''}
      </section>
    </main>
  `
}

async function createPlayer(event) {
  event.preventDefault()
  if (!canManage()) return

  const name = document.querySelector('#new-player-name').value.trim()
  const age_group = document.querySelector('#new-player-team').value
  const dob = document.querySelector('#new-player-dob').value || null
  const rawJersey = document.querySelector('#new-player-jersey').value
  const jersey_number = rawJersey === '' ? null : Number(rawJersey)
  const position = document.querySelector('#new-player-position').value || null

  if (!name) return showMessage('Enter the player name.')
  if (rawJersey && (!Number.isInteger(jersey_number) || jersey_number < 1 || jersey_number > 99)) {
    return showMessage('Jersey number must be between 1 and 99.')
  }

  const { error } = await supabase.from('players').insert({
    name,
    age_group,
    date_of_birth: dob,
    jersey_number,
    position
  })

  if (error) return showMessage('Unable to register player: ' + error.message)

  await loadPlayers()
  showMessage(`${name} registered successfully.`)
  render()
}

async function editPlayer(id) {
  if (!canManage()) return

  const p = players.find(x => String(x.id) === String(id))
  if (!p) return showMessage('Player not found.')

  const nameInput = prompt('Player full name:', p.name)
  if (nameInput === null) return
  const name = nameInput.trim()
  if (!name) return showMessage('Player name cannot be empty.')

  const team = prompt(`Team (${teamNames().join(', ')}):`, p.age_group || '')
  if (team === null) return
  if (!teamNames().includes(team.trim())) return showMessage('Please enter an active team name.')

  const jerseyInput = prompt('Jersey number (leave blank if unassigned):', p.jersey_number ?? '')
  if (jerseyInput === null) return
  const jersey_number = jerseyInput.trim() ? Number(jerseyInput) : null
  if (jerseyInput.trim() && (!Number.isInteger(jersey_number) || jersey_number < 1 || jersey_number > 99)) {
    return showMessage('Jersey number must be between 1 and 99.')
  }

  const positionInput = prompt(`Position (${POSITIONS.join(', ')}):`, p.position || '')
  if (positionInput === null) return
  const position = positionInput.trim() || null
  if (position && !POSITIONS.includes(position)) return showMessage('Please enter a valid position.')

  const dobInput = prompt('Date of birth (YYYY-MM-DD):', p.date_of_birth || '')
  if (dobInput === null) return

  const { error } = await supabase.from('players')
    .update({
      name,
      age_group: team.trim(),
      jersey_number,
      position,
      date_of_birth: dobInput.trim() || null
    })
    .eq('id', id)

  if (error) return showMessage('Unable to update player: ' + error.message)

  await loadPlayers()
  showMessage('Player details updated.')
  render()
}

async function deletePlayer(id, name) {
  if (!canManage()) return

  if (!confirm(
    `Remove ${name} from the player register?\n\nThis may be blocked if the player has linked records such as attendance or matchday selections.`
  )) return

  const { data, error } = await supabase.from('players')
    .delete()
    .eq('id', id)
    .select('id')

  if (error) return showMessage('Unable to remove player: ' + error.message)
  if (!data?.length) {
    return showMessage('Player was not removed. Check your Supabase delete permissions.')
  }

  await loadPlayers()
  showMessage(`${name} removed.`)
  render()
}

// SQUAD MANAGEMENT - NORMAL TEAM ROSTERS

function squadManagementPage() {
  if (staffOnlyPage()) return ''

  const active = activeTeams()

  return `
    ${header()}
    <main class="container">
      ${backButton()}

      <div class="page-heading">
        <h2>Squad Management</h2>
        <p class="muted">Manage registered team rosters and move players between teams.</p>
      </div>

      <section class="management-panel">
        <h3>${icon('users', 19)} Transfer Player</h3>
        <form id="transfer-player-form" class="portal-form-grid">
          <div class="form-span">
            <label for="transfer-player-search">Player Name</label>
            <input id="transfer-player-search" type="search" list="transfer-player-options"
              placeholder="Search player name..." autocomplete="off" required>
            <datalist id="transfer-player-options">
              ${players.slice().sort((a, b) => a.name.localeCompare(b.name)).map(p =>
                `<option value="${esc(p.name)} — ${esc(p.age_group || 'No team')}"></option>`
              ).join('')}
            </datalist>
            <input id="transfer-player" type="hidden" value="">
          </div>
          <div class="form-span">
            <label>Move To Team</label>
            <select id="transfer-team" required>${teamOptions()}</select>
          </div>
          <div class="form-span">
            <button type="submit" class="primary-btn">Transfer Player</button>
          </div>
        </form>
      </section>

      <div class="section-heading">
        <h3>Team Rosters</h3>
        <span class="muted">${active.length} active teams</span>
      </div>

      <section class="profile-team-groups">
        ${active.map(team => {
          const group = players.filter(p => p.age_group === team.name)
            .sort((a, b) => a.name.localeCompare(b.name))

          return `
            <details class="profile-team-section">
              <summary class="profile-team-heading">
                <div class="profile-team-title">
                  <h3>${esc(team.name)} SQUAD</h3>
                  <small>Coach: ${esc(team.coach_name || 'Not assigned')}</small>
                </div>
                <div class="profile-team-right">
                  <span class="profile-team-count">${group.length} PLAYERS</span>
                  <span class="profile-chevron">${icon('chevron', 19)}</span>
                </div>
              </summary>

              <div class="profile-team-content">
                <div class="roster-list">
                  ${group.map(p => `
                    <article class="player-card">
                      <div class="player-number">${jerseyDisplay(p)}</div>
                      <div class="player-info">
                        <strong>${esc(p.name)}</strong>
                        <small>${esc(p.position || 'Position not assigned')}</small>
                      </div>
                      <button class="view-btn" data-action="edit-player" data-id="${p.id}">
                        Manage
                      </button>
                    </article>
                  `).join('') || '<div class="empty-state">No players in this squad.</div>'}
                </div>
              </div>
            </details>
          `
        }).join('')}
      </section>
    </main>
  `
}

async function transferPlayer(event) {
  event.preventDefault()
  if (!canManage()) return

  const playerSearch = document.querySelector('#transfer-player-search')?.value.trim() || ''
  const selectedPlayer = players.find(p =>
    (p.name + ' — ' + (p.age_group || 'No team')).toLowerCase() === playerSearch.toLowerCase()
  )
  const playerId = selectedPlayer?.id || ''
  const team = document.querySelector('#transfer-team').value
  const player = players.find(p => String(p.id) === String(playerId))

  if (!player || !team) return showMessage('Select a player and destination team.')
  if (player.age_group === team) return showMessage('This player is already in that team.')

  const { error } = await supabase.from('players')
    .update({ age_group: team })
    .eq('id', playerId)

  if (error) return showMessage('Unable to transfer player: ' + error.message)

  await loadPlayers()
  showMessage(`${player.name} transferred to ${team}.`)
  render()
}

// ATTENDANCE

async function attendancePage() {
  const roster = visiblePlayers()
  const ids = roster.map(p => p.id)

  let q = supabase.from('activities').select('*')
    .order('activity_date', { ascending: true })

  if (!canManage()) q = q.eq('is_published', true)

  const { data, error } = await q
  if (error) throw error

  const visibleTeams = [...new Set(roster.map(p => p.age_group))]
  const activities = (data || []).filter(a =>
    profile.role === 'admin' || !a.age_group || visibleTeams.includes(a.age_group)
  )

  let responses = []
  if (ids.length) {
    const { data: rows, error: responseError } = await supabase
      .from('responses').select('*').in('player_id', ids)
    if (responseError) throw responseError
    responses = rows || []
  }

  root.innerHTML = `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Attendance</h2>
        <p class="muted">Training and match availability</p>
      </div>

      ${canManage() ? createActivityForm() : ''}

      ${renderActivitySection('Upcoming Activities',
        activities.filter(a => !dateIsPast(a.activity_date)), roster, responses, 'upcoming')}

      ${renderActivitySection('Past Activities',
        activities.filter(a => dateIsPast(a.activity_date)), roster, responses, 'past')}
    </main>
  `
}

function createActivityForm() {
  return `
    <section class="activity-card">
      <h3>${icon('plus', 19)} Create New Activity</h3>
      <form id="create-activity-form">
        <label>Team / Age Group</label>
        <select id="activity-team" required>${teamOptions('U12')}</select>

        <label>Activity Type</label>
        <select id="activity-type" required>
          <option value="training">Training</option>
          <option value="match">Match</option>
        </select>

        <label>Activity Title</label>
        <input id="activity-title" type="text" placeholder="e.g. U12 Training" required>

        <label>Date</label>
        <input id="activity-date" type="date" required>

        <label>Start Time</label>
        <input id="activity-time" type="time" required>

        <label>Venue</label>
        <input id="activity-venue" type="text" placeholder="Enter venue" required>

        <label class="publish-option">
          <input id="activity-published" type="checkbox" checked>
          Publish to parents immediately
        </label>

        <button type="submit" class="primary-btn">Create Activity</button>
      </form>
    </section>
  `
}

function renderActivitySection(title, activities, roster, responses, type) {
  return `
    <section class="activity-section">
      <div class="section-heading">
        <h3>${title}</h3>
        <span class="muted">${activities.length} activities</span>
      </div>
      ${activities.length
        ? activities.map(a => renderActivityCard(a, roster, responses, type)).join('')
        : `<div class="empty-state">No ${type === 'past' ? 'past' : 'upcoming'} activities.</div>`}
    </section>
  `
}

function renderActivityCard(a, roster, responses, sectionType) {
  const group = roster.filter(p => !a.age_group || p.age_group === a.age_group)
  const rows = responses.filter(r => String(r.activity_id) === String(a.id))
  const yes = rows.filter(r => r.answer === 'yes').length
  const no = rows.filter(r => r.answer === 'no').length

  return `
    <details class="activity-card collapsible-activity">
      <summary class="activity-summary">
        <div class="activity-summary-main">
          <div class="activity-type-icon">${icon(a.activity_type === 'match' ? 'trophy' : 'football', 23)}</div>
          <div class="activity-summary-info">
            <strong>${esc(a.title)}</strong>
            <small>${esc(a.age_group || 'All Teams')} | ${formatDate(a.activity_date)}</small>
            <small>${esc(formatTime(a.start_time))}${a.venue ? ' | ' + esc(a.venue) : ''}</small>
          </div>
        </div>
        <span class="collapse-arrow">${icon('chevron', 19)}</span>
      </summary>

      <div class="activity-content">
        <div class="activity-meta">
          <div><label>Team</label><strong>${esc(a.age_group || 'All Teams')}</strong></div>
          <div><label>Date</label><strong>${formatDate(a.activity_date)}</strong></div>
          <div><label>Time</label><strong>${esc(formatTime(a.start_time))}</strong></div>
          <div><label>Venue</label><strong>${esc(a.venue || '-')}</strong></div>
        </div>

        <div class="attendance-summary">
          <div class="attendance-stat"><strong>${yes}</strong><small>Attending</small></div>
          <div class="attendance-stat"><strong>${no}</strong><small>Absent</small></div>
          <div class="attendance-stat"><strong>${Math.max(0, group.length - yes - no)}</strong><small>No response</small></div>
        </div>

        <h4>Player Attendance</h4>
        ${group.length
          ? group.map(p => renderAttendancePlayer(
              p,
              rows.find(r => String(r.player_id) === String(p.id)),
              a,
              sectionType
            )).join('')
          : '<div class="empty-state">No players assigned to this team.</div>'}

        ${canManage() ? `
          <div class="activity-admin-actions">
            <button class="delete-btn" data-action="delete-activity"
              data-activity="${a.id}" data-title="${esc(a.title)}">Delete Activity</button>
          </div>
        ` : ''}
      </div>
    </details>
  `
}

function renderAttendancePlayer(p, response, activity, sectionType) {
  const answer = response?.answer || ''
  const canRespond = profile.role === 'parent' && sectionType === 'upcoming'

  return `
    <div class="attendance-player">
      <div class="attendance-player-info">
        <strong>${esc(p.name)}</strong>
        <small>${p.jersey_number != null ? '#' + esc(p.jersey_number) : ''}</small>
      </div>

      ${canRespond ? `
        <div class="attendance-controls">
          <select class="attendance-select" data-player="${p.id}" data-activity="${activity.id}">
            <option value="" ${!answer ? 'selected' : ''}>Select</option>
            <option value="yes" ${answer === 'yes' ? 'selected' : ''}>Attending</option>
            <option value="no" ${answer === 'no' ? 'selected' : ''}>Absent</option>
          </select>

          ${answer === 'no' ? `
            <input class="absence-reason" data-player="${p.id}" data-activity="${activity.id}"
              type="text" placeholder="Reason for absence (optional)"
              value="${esc(response?.absence_reason || '')}">
          ` : ''}

          <button class="small-save-btn" data-action="save-attendance"
            data-player="${p.id}" data-activity="${activity.id}">Save</button>
        </div>
      ` : `
        <div class="attendance-status ${
          answer === 'yes' ? 'status-yes' :
          answer === 'no' ? 'status-no' : 'status-pending'
        }">${answer === 'yes' ? 'Attending' : answer === 'no' ? 'Absent' : 'No response'}</div>
        ${answer === 'no' && response?.absence_reason
          ? `<small class="absence-note">${esc(response.absence_reason)}</small>` : ''}
      `}
    </div>
  `
}

async function createActivity(event) {
  event.preventDefault()
  if (!canManage()) return

  const payload = {
    age_group: document.querySelector('#activity-team').value,
    activity_type: document.querySelector('#activity-type').value,
    title: document.querySelector('#activity-title').value.trim(),
    activity_date: document.querySelector('#activity-date').value,
    start_time: document.querySelector('#activity-time').value,
    venue: document.querySelector('#activity-venue').value.trim(),
    is_published: document.querySelector('#activity-published').checked
  }

  const { error } = await supabase.from('activities').insert(payload)
  if (error) return showMessage('Unable to create activity: ' + error.message)

  await notificationCenter.refresh()
  showMessage(`${payload.age_group} activity created successfully.`)
  await attendancePage()
}

async function saveAttendance(playerId, activityId) {
  if (profile.role !== 'parent') return

  const select = document.querySelector(
    `.attendance-select[data-player="${playerId}"][data-activity="${activityId}"]`
  )

  if (!select?.value) return showMessage('Please select attending or absent.')

  const answer = select.value
  const reasonInput = document.querySelector(
    `.absence-reason[data-player="${playerId}"][data-activity="${activityId}"]`
  )

  const { error } = await supabase.from('responses').upsert({
    activity_id: activityId,
    player_id: playerId,
    responded_by: user.id,
    answer,
    absence_reason: answer === 'no' ? (reasonInput?.value.trim() || null) : null
  }, { onConflict: 'activity_id,player_id' })

  if (error) return showMessage('Unable to save attendance: ' + error.message)

  showMessage('Attendance response saved.')
  await notificationCenter.refresh()
  await attendancePage()
}

async function deleteActivity(id, title) {
  if (!canManage() || !confirm(
    `Are you sure you want to delete "${title}"?\n\nThis action cannot be undone.`
  )) return

  const { data, error } = await supabase.from('activities')
    .delete().eq('id', id).select('id')

  if (error) return showMessage('Unable to delete activity: ' + error.message)
  if (!data?.length) return showMessage('The activity was not deleted. Check your Supabase delete permissions.')

  await notificationCenter.refresh()
  showMessage('Activity deleted.')
  await attendancePage()
}

// FIXTURES AND RESULTS

async function loadFixtures() {
  let q = supabase.from('fixtures').select('*')
    .order('fixture_date', { ascending: true })

  if (!canManage()) q = q.eq('is_published', true)

  const [{ data, error }, competitionResult] = await Promise.all([
    q,
    supabase.from('syl_competitions').select('id, age_group, division, season, is_active')
      .order('age_group').order('division').order('season', { ascending: false })
  ])
  if (error) throw error
  if (competitionResult.error) throw competitionResult.error
  sylCompetitions = competitionResult.data || []

  const names = [...new Set(visiblePlayers().map(p => p.age_group))]
  fixtures = (data || []).filter(f =>
    profile.role === 'admin' || !f.age_group || names.includes(f.age_group)
  )
}

function sylAgeGroupForTeamName(teamName = '') {
  const normalized = String(teamName).trim().toUpperCase()
  if (normalized === '8B') return 'U8'
  const match = normalized.match(/^(U\d{1,2})\b/)
  return match ? match[1] : normalized
}

function sylCompetitionOptions(selectedId = '', ageGroup = '') {
  const sylAgeGroup = sylAgeGroupForTeamName(ageGroup)
  return '<option value="">Not an SYL league fixture</option>' +
    sylCompetitions.filter(c => (!sylAgeGroup || String(c.age_group).toUpperCase() === sylAgeGroup) && (c.is_active !== false || String(c.id) === String(selectedId || ''))).map(c => {
      const label = c.age_group + ' · ' + c.division + ' · ' + c.season
      return '<option value="' + esc(c.id) + '" ' +
        (String(c.id) === String(selectedId || '') ? 'selected' : '') + (c.is_active === false ? ' disabled' : '') + '>' +
        esc(label) + '</option>'
    }).join('')
}

function fixtureForm(fixture = null) {
  const editing = Boolean(fixture)
  return `
    <section class="activity-card" id="fixture-editor">
      <h3>${icon(editing ? 'edit' : 'plus', 19)} ${editing ? 'Edit Fixture / Result' : 'Add Fixture / Result'}</h3>
      <form id="fixture-form" class="portal-form-grid">
        <div>
          <label>Team</label>
          <select id="fixture-team" required>${teamOptions(fixture?.age_group || 'U12')}</select>
        </div>
        <div>
          <label>Competition</label>
          <input id="fixture-competition" value="${esc(fixture?.competition || '')}" placeholder="e.g. League / Cup">
        </div>
        <div class="form-span">
          <label>SYL League Competition (optional)</label>
          <select id="fixture-syl-competition">${sylCompetitionOptions(fixture?.syl_competition_id || '', fixture?.age_group || 'U12')}</select>
          <small class="muted">Select an SYL competition to synchronise this match with League Centre. Leave unselected for friendlies and cup matches.</small>
        </div>
        <div>
          <label>Opponent</label>
          <input id="fixture-opponent" value="${esc(fixture?.opponent || '')}" required placeholder="Opponent name">
        </div>
        <div>
          <label>Home or Away</label>
          <select id="fixture-location">
            <option value="Home" ${(fixture?.home_away || 'Home') === 'Home' ? 'selected' : ''}>Home</option>
            <option value="Away" ${fixture?.home_away === 'Away' ? 'selected' : ''}>Away</option>
            <option value="Neutral" ${fixture?.home_away === 'Neutral' ? 'selected' : ''}>Neutral</option>
          </select>
        </div>
        <div>
          <label>Date</label>
          <input id="fixture-date" type="date" value="${esc(fixture?.fixture_date || '')}" required>
        </div>
        <div>
          <label>Kick-off</label>
          <input id="fixture-time" type="time" value="${esc(fixture?.kick_off || '')}">
        </div>
        <div class="form-span">
          <label>Venue</label>
          <input id="fixture-venue" value="${esc(fixture?.venue || '')}" placeholder="Match venue">
        </div>
        <div>
          <label>Our score (optional)</label>
          <input id="fixture-home-score" type="number" min="0" value="${fixture?.home_score ?? ''}" placeholder="-">
        </div>
        <div>
          <label>Opponent score (optional)</label>
          <input id="fixture-away-score" type="number" min="0" value="${fixture?.away_score ?? ''}" placeholder="-">
        </div>
        <label class="publish-option form-span">
          <input id="fixture-published" type="checkbox" ${fixture?.is_published !== false ? 'checked' : ''}> Publish to parents
        </label>
        <div class="form-span" style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="primary-btn" type="submit">${editing ? 'Save Changes' : 'Save Fixture'}</button>
          ${editing ? '<button class="secondary-btn" type="button" data-action="cancel-fixture-edit">Cancel</button>' : ''}
        </div>
      </form>
    </section>
  `
}
function fixtureMatchesSearch(f, query) {
  if (!query) return true
  const searchable = [
    f.opponent, f.age_group, f.competition, f.venue, f.home_away,
    f.fixture_date, formatDate(f.fixture_date), f.home_score, f.away_score
  ].filter(value => value !== null && value !== undefined).join(' ').toLowerCase()
  return searchable.includes(query.toLowerCase())
}

function fixtureCard(f) {
  const hasScore = f.home_score !== null && f.home_score !== undefined &&
    f.away_score !== null && f.away_score !== undefined

  const score = hasScore
    ? `<div class="fixture-score">${f.home_score} <span>-</span> ${f.away_score}</div>`
    : '<div class="fixture-upcoming-label">UPCOMING</div>'

  return `
    <article class="fixture-card">
      <div class="fixture-card-top">
        <span class="team-badge">${esc(f.age_group || 'Academy')}</span>
        <span class="muted">${esc(f.competition || 'Fixture')}${f.syl_competition_id ? ' · SYL LINKED' : ''}</span>
      </div>

      <div class="fixture-teams">
        <div class="fixture-side">
          <strong>Gaulois Aerion Academy</strong>
          <small>${esc(f.home_away || 'Home')}</small>
        </div>
        ${score}
        <div class="fixture-side fixture-opponent">
          <strong>${esc(f.opponent)}</strong>
          <small>Opponent</small>
        </div>
      </div>

      <div class="fixture-details">
        <span>${icon('calendar', 15)} ${formatDate(f.fixture_date)}</span>
        ${f.kick_off ? `<span>${icon('clock', 15)} ${esc(formatTime(f.kick_off))}</span>` : ''}
        ${f.venue ? `<span>${icon('pin', 15)} ${esc(f.venue)}</span>` : ''}
      </div>

      ${['U8','U9','U10','U11','U12','U15'].includes(f.age_group) ? `<div class="fixture-media-action"><button class="secondary-btn" data-action="match-media" data-id="${f.id}">View Match Media</button></div>` : ''}
      ${canManage() ? `
        <div class="fixture-admin-actions">
          <button class="view-btn" data-action="edit-fixture" data-id="${f.id}">${icon('edit', 14)} Edit</button>
          <button class="delete-btn" data-action="delete-fixture"
            data-id="${f.id}" data-opponent="${esc(f.opponent)}">Delete</button>
        </div>
      ` : ''}
    </article>
  `
}

async function fixturesPage(reload = true) {
  if (reload) await loadFixtures()

  const matchingFixtures = fixtures.filter(f => fixtureMatchesSearch(f, fixtureSearch.trim()))
  const upcoming = matchingFixtures.filter(f => !dateIsPast(f.fixture_date)).slice().sort((a, b) =>
    fixtureUpcomingSort === 'date-desc'
      ? String(b.fixture_date || '').localeCompare(String(a.fixture_date || ''))
      : String(a.fixture_date || '').localeCompare(String(b.fixture_date || ''))
  )
  const past = matchingFixtures.filter(f => dateIsPast(f.fixture_date)).slice().sort((a, b) =>
    fixtureResultsSort === 'date-asc'
      ? String(a.fixture_date || '').localeCompare(String(b.fixture_date || ''))
      : String(b.fixture_date || '').localeCompare(String(a.fixture_date || ''))
  )
  const pastPageCount = Math.max(1, Math.ceil(past.length / FIXTURE_RESULTS_PER_PAGE))
  fixtureResultsPage = Math.min(fixtureResultsPage, pastPageCount)
  const pastPageItems = past.slice(
    (fixtureResultsPage - 1) * FIXTURE_RESULTS_PER_PAGE,
    fixtureResultsPage * FIXTURE_RESULTS_PER_PAGE
  )
  const editingFixture = editingFixtureId
    ? fixtures.find(f => String(f.id) === String(editingFixtureId))
    : null

  root.innerHTML = `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Fixtures & Results</h2>
        <p class="muted">Upcoming matches, scores and competition updates.</p>
      </div>

      ${canManage() ? fixtureForm(editingFixture) : ''}

      <div class="fixture-search-wrap">
        <label for="fixture-search">Search fixtures</label>
        <div class="fixture-search-field">
          ${icon('search', 18)}
          <input id="fixture-search" type="search" value="${esc(fixtureSearch)}"
            placeholder="Search opponent, team, competition or venue..." autocomplete="off">
          ${fixtureSearch ? '<button type="button" class="fixture-search-clear" data-action="clear-fixture-search" aria-label="Clear fixture search">Clear</button>' : ''}
        </div>
        ${fixtureSearch ? `<small class="muted">${matchingFixtures.length} matching ${matchingFixtures.length === 1 ? 'fixture' : 'fixtures'}</small>` : ''}
      </div>

      <section class="activity-section">
        <div class="section-heading">
          <h3>Upcoming Fixtures</h3>
          <label class="sort-control">Sort by
            <select data-fixture-sort="upcoming" aria-label="Sort upcoming fixtures">
              <option value="date-asc" ${fixtureUpcomingSort === 'date-asc' ? 'selected' : ''}>Date: earliest first</option>
              <option value="date-desc" ${fixtureUpcomingSort === 'date-desc' ? 'selected' : ''}>Date: latest first</option>
            </select>
          </label>
          <span class="muted">${upcoming.length} matches</span>
        </div>
        ${upcoming.length ? upcoming.map(fixtureCard).join('') : `<div class="empty-state">${fixtureSearch ? 'No upcoming fixtures match your search.' : 'No upcoming fixtures published.'}</div>`}
      </section>

      <section class="activity-section">
        <div class="section-heading">
          <h3>Past Results</h3>
          <label class="sort-control">Sort by
            <select data-fixture-sort="results" aria-label="Sort past results">
              <option value="date-desc" ${fixtureResultsSort === 'date-desc' ? 'selected' : ''}>Date: newest first</option>
              <option value="date-asc" ${fixtureResultsSort === 'date-asc' ? 'selected' : ''}>Date: oldest first</option>
            </select>
          </label>
          <span class="muted">${past.length} matches</span>
        </div>
        ${pastPageItems.length ? pastPageItems.map(fixtureCard).join('') : `<div class="empty-state">${fixtureSearch ? 'No past fixtures match your search.' : 'No past results available.'}</div>`}
        ${past.length > FIXTURE_RESULTS_PER_PAGE ? `
          <nav class="fixture-pagination" aria-label="Past results pages">
            <button type="button" class="secondary-btn" data-action="past-fixtures-prev" ${fixtureResultsPage <= 1 ? 'disabled' : ''}>${icon('back', 15)} Previous</button>
            <span>Page <strong>${fixtureResultsPage}</strong> of <strong>${pastPageCount}</strong></span>
            <button type="button" class="secondary-btn" data-action="past-fixtures-next" ${fixtureResultsPage >= pastPageCount ? 'disabled' : ''}>Next ${icon('arrow', 15)}</button>
          </nav>
        ` : ''}
      </section>
    </main>
  `
}
async function createFixture(event) {
  event.preventDefault()
  if (!canManage()) return

  const homeRaw = document.querySelector('#fixture-home-score').value
  const awayRaw = document.querySelector('#fixture-away-score').value

  const payload = {
    age_group: document.querySelector('#fixture-team').value,
    competition: document.querySelector('#fixture-competition').value.trim() || null,
    opponent: document.querySelector('#fixture-opponent').value.trim(),
    home_away: document.querySelector('#fixture-location').value,
    fixture_date: document.querySelector('#fixture-date').value,
    kick_off: document.querySelector('#fixture-time').value || null,
    venue: document.querySelector('#fixture-venue').value.trim() || null,
    home_score: homeRaw === '' ? null : Number(homeRaw),
    away_score: awayRaw === '' ? null : Number(awayRaw),
    is_published: document.querySelector('#fixture-published').checked,
    syl_competition_id: document.querySelector('#fixture-syl-competition').value || null
  }

  if (payload.syl_competition_id && !payload.competition) {
    const selectedCompetition = sylCompetitions.find(c => String(c.id) === String(payload.syl_competition_id))
    if (selectedCompetition) payload.competition = selectedCompetition.division + ' · ' + selectedCompetition.season
  }

  if (!payload.opponent || !payload.fixture_date) {
    return showMessage('Please enter an opponent and match date.')
  }

  let result
  if (editingFixtureId) {
    result = await supabase.from('fixtures')
      .update(payload)
      .eq('id', editingFixtureId)
      .select('id')
  } else {
    result = await supabase.from('fixtures')
      .insert({ ...payload, created_by: user.id })
      .select('id')
  }

  if (result.error) {
    return showMessage('Unable to ' + (editingFixtureId ? 'update' : 'save') + ' fixture: ' + result.error.message)
  }
  if (!result.data?.length) {
    return showMessage('No fixture was changed. Check your Supabase fixtures UPDATE permission.')
  }

  editingFixtureId = null
  showMessage('Fixture ' + (result.data.length ? 'saved successfully.' : 'updated.') )
  await fixturesPage()
}
async function deleteFixture(id, opponent) {
  if (!canManage() || !confirm(`Delete the fixture against ${opponent}?`)) return

  const { data, error } = await supabase.from('fixtures')
    .delete().eq('id', id).select('id')

  if (error) return showMessage('Unable to delete fixture: ' + error.message)
  if (!data?.length) return showMessage('Fixture was not deleted. Check your Supabase permissions.')

  showMessage('Fixture deleted.')
  await fixturesPage()
}

// ANNOUNCEMENTS

async function loadAnnouncements() {
  let q = supabase.from('announcements').select('*')
    .order('created_at', { ascending: false })

  if (!canManage()) q = q.eq('is_published', true)

  const { data, error } = await q
  if (error) throw error

  const names = [...new Set(visiblePlayers().map(p => p.age_group))]
  announcements = (data || []).filter(a =>
    profile.role === 'admin' || !a.age_group || names.includes(a.age_group)
  )
}

function announcementForm() {
  return `
    <section class="activity-card">
      <h3>${icon('plus', 19)} Post Announcement</h3>
      <form id="announcement-form">
        <label>Audience</label>
        <select id="announcement-team">
          <option value="">All Academy Teams</option>
          ${teamOptions()}
        </select>

        <label>Announcement Title</label>
        <input id="announcement-title" required maxlength="120" placeholder="e.g. Training venue update">

        <label>Message</label>
        <textarea id="announcement-body" rows="4" required placeholder="Write your announcement..."></textarea>

        <label class="publish-option">
          <input id="announcement-published" type="checkbox" checked> Publish immediately
        </label>

        <button type="submit" class="primary-btn">Publish Announcement</button>
      </form>
    </section>
  `
}

async function announcementsPage() {
  await loadAnnouncements()

  root.innerHTML = `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Announcements</h2>
        <p class="muted">Academy news and important team updates.</p>
      </div>

      ${canManage() ? announcementForm() : ''}

      <section class="announcement-list">
        ${announcements.length ? announcements.map(a => `
          <article class="announcement-card">
            <div class="announcement-card-top">
              <span class="team-badge">${esc(a.age_group || 'All Teams')}</span>
              <small>${a.created_at ? new Date(a.created_at).toLocaleDateString('en-SG', {
                day: 'numeric', month: 'short', year: 'numeric'
              }) : ''}</small>
            </div>
            <h3>${esc(a.title)}</h3>
            <p>${esc(a.body).replace(/\n/g, '<br>')}</p>
            ${canManage() ? `
              <div class="fixture-admin-actions">
                <button class="delete-btn" data-action="delete-announcement"
                  data-id="${a.id}" data-title="${esc(a.title)}">Delete</button>
              </div>
            ` : ''}
          </article>
        `).join('') : '<div class="empty-state">There are no announcements at the moment.</div>'}
      </section>
    </main>
  `
}

async function createAnnouncement(event) {
  event.preventDefault()
  if (!canManage()) return

  const payload = {
    age_group: document.querySelector('#announcement-team').value || null,
    title: document.querySelector('#announcement-title').value.trim(),
    body: document.querySelector('#announcement-body').value.trim(),
    is_published: document.querySelector('#announcement-published').checked,
    created_by: user.id
  }

  if (!payload.title || !payload.body) return showMessage('Please enter a title and message.')

  const { error } = await supabase.from('announcements').insert(payload)
  if (error) return showMessage('Unable to publish announcement: ' + error.message)

  showMessage('Announcement saved.')
  await announcementsPage()
}

async function deleteAnnouncement(id, title) {
  if (!canManage() || !confirm(`Delete announcement "${title}"?`)) return

  const { data, error } = await supabase.from('announcements')
    .delete().eq('id', id).select('id')

  if (error) return showMessage('Unable to delete announcement: ' + error.message)
  if (!data?.length) return showMessage('Announcement was not deleted. Check your Supabase permissions.')

  showMessage('Announcement deleted.')
  await announcementsPage()
}

// MATCHDAY SQUADS

// Staff use the normal players table.
// Parents get a separate, limited squad roster from a secure Supabase view.
// This prevents squad visibility from exposing dates of birth or other player data.

async function loadSquadRoster() {
  if (canManage()) {
    squadRosterPlayers = players
    return
  }

  const { data, error } = await supabase
    .from('parent_team_squad_players')
    .select('id, name, age_group, position, jersey_number')
    .order('name')

  if (error) {
    throw new Error(
      'The team squad list could not be loaded. Please check the parent_team_squad_players view and its permissions. ' +
      error.message
    )
  }

  squadRosterPlayers = data || []
}

async function loadSquads() {
  const { data, error } = await supabase
    .from('fixture_squad_players')
    .select('*')

  if (error) throw error
  squadSelections = data || []
}

function renderSquadMatch(f, roster, isPast = false) {
  const squad = squadSelections.filter(s =>
    String(s.fixture_id) === String(f.id)
  )

  // Use the limited team roster for parents and the full player records for staff.
  const squadPlayers = squad.map(s =>
    squadRosterPlayers.find(p => String(p.id) === String(s.player_id))
  ).filter(Boolean).sort((a, b) => {
    const aNum = Number(a.jersey_number) || 999
    const bNum = Number(b.jersey_number) || 999
    return aNum - bNum || a.name.localeCompare(b.name)
  })

  const eligiblePlayers = roster.filter(p =>
    !f.age_group || p.age_group === f.age_group
  ).sort((a, b) => a.name.localeCompare(b.name))

  return `
    <details class="squad-match-card">
      <summary class="squad-match-summary">
        <div class="squad-match-main">
          <div class="activity-type-icon">${icon('trophy', 23)}</div>
          <div class="squad-match-info">
            <div class="squad-match-title-row">
              <span class="team-badge">${esc(f.age_group || 'Academy')}</span>
              ${isPast
                ? '<span class="squad-status squad-status-past">COMPLETED</span>'
                : '<span class="squad-status squad-status-upcoming">UPCOMING</span>'}
            </div>
            <h3>Gaulois Aerion Academy vs ${esc(f.opponent)}</h3>
            <p class="muted">${formatDate(f.fixture_date)}</p>
            <small class="muted">
              ${f.kick_off ? icon('clock', 13) + ' ' + esc(formatTime(f.kick_off)) : ''}
              ${f.venue ? ' · ' + icon('pin', 13) + ' ' + esc(f.venue) : ''}
            </small>
          </div>
        </div>
        <div class="squad-match-right">
          <span class="squad-count">${squadPlayers.length} selected</span>
          <span class="collapse-arrow">${icon('chevron', 19)}</span>
        </div>
      </summary>

      <div class="squad-match-content">
        <div class="squad-content-heading">
          <div>
            <h4>Full Matchday Squad</h4>
            <p class="muted">${squadPlayers.length} players selected</p>
          </div>
        </div>

        ${canManage() ? `
          <details class="squad-editor">
            <summary>
              ${squadPlayers.length ? 'Edit Matchday Squad' : 'Select Matchday Squad'}
              <span>${icon('chevron', 17)}</span>
            </summary>

            <div class="squad-player-options">
              ${eligiblePlayers.length ? eligiblePlayers.map(p => `
                <label class="squad-player-option">
                  <input type="checkbox" class="squad-check"
                    data-fixture="${f.id}" value="${p.id}"
                    ${squad.some(s => String(s.player_id) === String(p.id)) ? 'checked' : ''}>
                  <span>
                    <strong>${esc(p.name)}</strong>
                    <small>${esc(p.position || 'Position not assigned')}
                      ${p.jersey_number != null ? ' | #' + esc(p.jersey_number) : ''}
                    </small>
                  </span>
                </label>
              `).join('') : '<div class="empty-state">No eligible players found.</div>'}
            </div>

            <button class="primary-btn" data-action="save-squad" data-fixture="${f.id}">
              Save Squad
            </button>
          </details>
        ` : ''}

        <div class="selected-squad-list">
          ${squadPlayers.length ? squadPlayers.map(p => `
            <div class="squad-selected-player">
              <span class="player-number">${jerseyDisplay(p)}</span>
              <strong>${esc(p.name)}</strong>
              <small>${esc(p.position || 'Position not assigned')}</small>
            </div>
          `).join('') : '<div class="empty-state">The matchday squad has not been announced yet.</div>'}
        </div>

        ${!canManage()
          ? '<p class="muted squad-parent-note">You are viewing the full matchday squad for your team. This list is view-only.</p>'
          : ''}
      </div>
    </details>
  `
}

async function squadsPage() {
  await loadFixtures()
  await loadSquadRoster()
  await loadSquads()

  // Parent fixtures remain limited to teams linked to their account.
  // The separate squad roster only supplies names and football details
  // for the selected players in those team fixtures.
  const linkedRoster = visiblePlayers()

  const names = profile.role === 'parent'
    ? [...new Set(linkedRoster.map(p => p.age_group).filter(Boolean))]
    : teamNames()

  const teamFixtures = fixtures.filter(f =>
    !f.age_group || names.includes(f.age_group)
  )

  const upcoming = teamFixtures.filter(f => !dateIsPast(f.fixture_date))
    .sort((a, b) => a.fixture_date.localeCompare(b.fixture_date))

  const past = teamFixtures.filter(f => dateIsPast(f.fixture_date))
    .sort((a, b) => b.fixture_date.localeCompare(a.fixture_date))

  root.innerHTML = `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Matchday Squad</h2>
        <p class="muted">View the full selected squad for your team's upcoming and previous matches.</p>
      </div>

      <section class="activity-section squad-list-section">
        <div class="section-heading">
          <h3>Upcoming Matches</h3>
          <span class="muted">${upcoming.length} matches</span>
        </div>
        ${upcoming.length
          ? upcoming.map(f => renderSquadMatch(f, linkedRoster, false)).join('')
          : '<div class="empty-state">No upcoming fixtures are available for your team.</div>'}
      </section>

      <section class="activity-section squad-list-section">
        <details class="squad-previous-section">
          <summary class="squad-previous-heading">
            <div>
              <h3>Previous Matches</h3>
              <small class="muted">${past.length} completed ${past.length === 1 ? 'match' : 'matches'}</small>
            </div>
            <span class="collapse-arrow">${icon('chevron', 19)}</span>
          </summary>
          <div class="squad-previous-content">
            ${past.length
              ? past.map(f => renderSquadMatch(f, linkedRoster, true)).join('')
              : '<div class="empty-state">No previous matches available.</div>'}
          </div>
        </details>
      </section>
    </main>
  `
}

async function saveSquad(fixtureId) {
  if (!canManage()) return

  const selected = [...document.querySelectorAll(
    `.squad-check[data-fixture="${fixtureId}"]:checked`
  )].map(el => el.value)

  const fixture = fixtures.find(f => String(f.id) === String(fixtureId))
  if (!fixture) return showMessage('Fixture not found. Refresh and try again.')

  const eligible = visiblePlayers()
    .filter(p => !fixture.age_group || p.age_group === fixture.age_group)
    .map(p => String(p.id))

  const { error: deleteError } = await supabase.from('fixture_squad_players')
    .delete().eq('fixture_id', fixtureId).in('player_id', eligible)

  if (deleteError) return showMessage('Unable to update squad: ' + deleteError.message)

  if (selected.length) {
    const rows = selected.map(playerId => ({
      fixture_id: fixtureId,
      player_id: playerId,
      selected_by: user.id
    }))

    const { error } = await supabase.from('fixture_squad_players').insert(rows)
    if (error) return showMessage('Squad selections could not be saved: ' + error.message)
  }

  showMessage('Matchday squad updated.')
  await squadsPage()
}

// ADMIN PARENT MANAGEMENT

async function parentManagementPage() {
  if (!isAdmin()) {
    currentPage = 'home';
    return homePage();
  }

  const { data, error } = await supabase.functions.invoke('create-staff-user', {
    body: { action: 'list_parent_links' }
  });
  if (error) throw new Error(error.message || 'Parent accounts could not be loaded.');
  if (data?.error) throw new Error(data.error);

  const parents = data?.parents || [];
  const parentPlayers = data?.players || [];
  const links = data?.links || [];
  const parentOptions = parents.map(parent =>
    `<option value="${esc(parent.id)}">${esc(parent.full_name || 'Unnamed parent')} — ${esc(parent.email || 'Email unavailable')}</option>`
  ).join('');
  const playerOptions = parentPlayers.map(player =>
    `<option value="${esc(player.id)}">${esc(player.name)} — ${esc(player.age_group || 'Team not assigned')}</option>`
  ).join('');
  const parentNames = new Map(parents.map(parent => [parent.id, parent.full_name || parent.email || 'Parent']));
  const playerNames = new Map(parentPlayers.map(player => [player.id, player.name || 'Player']));
  const playerTeams = new Map(parentPlayers.map(player => [player.id, player.age_group || 'Team not assigned']));

  // Organise links as age group → player → linked parent accounts.
  // Each parent-player relationship remains independently removable.
  const groupedLinks = new Map();
  links.forEach(link => {
    const teamName = playerTeams.get(link.player_id) || 'Team not assigned';
    if (!groupedLinks.has(teamName)) groupedLinks.set(teamName, new Map());
    const teamPlayers = groupedLinks.get(teamName);
    if (!teamPlayers.has(link.player_id)) teamPlayers.set(link.player_id, []);
    teamPlayers.get(link.player_id).push(link);
  });

  const sortedTeams = [...groupedLinks.keys()].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );
  const groupedLinksHtml = sortedTeams.map(teamName => {
    const teamPlayers = groupedLinks.get(teamName);
    const playerIds = [...teamPlayers.keys()].sort((a, b) =>
      (playerNames.get(a) || '').localeCompare(playerNames.get(b) || '', undefined, { sensitivity: 'base' })
    );
    const linkCount = [...teamPlayers.values()].reduce((total, playerLinks) => total + playerLinks.length, 0);
    return `
      <details class="parent-link-group">
        <summary>
          <span><strong>${esc(teamName)}</strong><small>${playerIds.length} player${playerIds.length === 1 ? '' : 's'} · ${linkCount} parent link${linkCount === 1 ? '' : 's'}</small></span>
          <span class="muted">View links</span>
        </summary>
        <div class="parent-link-group-content">
          ${playerIds.map(playerId => {
            const playerLinks = teamPlayers.get(playerId).slice().sort((a, b) =>
              (parentNames.get(a.parent_id) || '').localeCompare(parentNames.get(b.parent_id) || '', undefined, { sensitivity: 'base' })
            );
            const playerName = playerNames.get(playerId) || 'Player';
            return `
              <section class="parent-linked-player">
                <div class="parent-linked-player-heading">
                  <strong>${esc(playerName)}</strong>
                  <small>${playerLinks.length} linked parent${playerLinks.length === 1 ? '' : 's'}</small>
                </div>
                <div class="staff-access-list">
                  ${playerLinks.map(link => {
                    const parentName = parentNames.get(link.parent_id) || 'Parent account';
                    return `
                      <article class="staff-access-row">
                        <div class="staff-access-details">
                          <strong>${esc(parentName)}</strong>
                          <small>${esc(link.parent_email || '')}</small>
                        </div>
                        <button class="danger-btn" data-action="unlink-parent-player"
                          data-parent-id="${esc(link.parent_id)}"
                          data-player-id="${esc(link.player_id)}"
                          data-parent-name="${esc(parentName)}"
                          data-player-name="${esc(playerName)}">Unlink</button>
                      </article>
                    `;
                  }).join('')}
                </div>
              </section>
            `;
          }).join('')}
        </div>
      </details>
    `;
  }).join('');

  return `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Admin Parent Management</h2>
        <p class="muted">Link existing parent accounts to academy player profiles. Parent self-registration remains unchanged.</p>
      </div>
      <section class="activity-card">
        <h3>${icon('plus', 19)} Link Parent to Player</h3>
        ${parents.length && parentPlayers.length ? `
          <form id="parent-link-form">
            <label for="parent-account-select">Parent Account</label>
            <select id="parent-account-select" required>
              <option value="">Select a registered parent</option>
              ${parentOptions}
            </select>
            <label for="parent-player-select">Player</label>
            <select id="parent-player-select" required>
              <option value="">Select a player</option>
              ${playerOptions}
            </select>
            <p class="muted">You can link multiple children to one parent and multiple parents to one child.</p>
            <button type="submit" class="primary-btn">Link Parent to Player</button>
          </form>
        ` : '<div class="empty-state">You need at least one registered parent account and one player profile before creating a link.</div>'}
      </section>
      <section class="activity-card">
        <div class="section-heading">
          <div>
            <h3>Existing Parent–Player Links</h3>
            <p class="muted">Grouped by age group, then player. Expand a team to see each player's linked parent accounts.</p>
          </div>
        </div>
        ${links.length ? `
          <div class="parent-link-groups">
            ${groupedLinksHtml}
          </div>
        ` : '<div class="empty-state">No parent-player links have been created yet.</div>'}
      </section>
    </main>
  `;
}

async function saveParentPlayerLink(event) {
  event.preventDefault();
  if (!isAdmin()) throw new Error('Only administrators can link parent accounts to players.');
  const parentId = document.querySelector('#parent-account-select')?.value;
  const playerId = document.querySelector('#parent-player-select')?.value;
  if (!parentId || !playerId) throw new Error('Select both a parent account and a player.');

  const { data, error } = await supabase.functions.invoke('create-staff-user', {
    body: { action: 'link_parent_player', parentId, playerId }
  });
  if (error) throw new Error(error.message || 'The parent and player could not be linked.');
  if (data?.error) throw new Error(data.error);
  showMessage(data?.alreadyLinked ? 'This parent is already linked to that player.' : 'Parent successfully linked to player.');
  root.innerHTML = await parentManagementPage();
}

async function unlinkParentPlayer(parentId, playerId, parentName, playerName) {
  if (!isAdmin()) throw new Error('Only administrators can remove parent-player links.');
  if (!confirm(`Unlink ${parentName} from ${playerName}? The parent will no longer see this player's portal information.`)) return;

  const { data, error } = await supabase.functions.invoke('create-staff-user', {
    body: { action: 'unlink_parent_player', parentId, playerId }
  });
  if (error) throw new Error(error.message || 'The parent-player link could not be removed.');
  if (data?.error) throw new Error(data.error);
  showMessage('Parent-player link removed.');
  root.innerHTML = await parentManagementPage();
}

// STAFF ACCOUNT MANAGEMENT

async function staffAccountsPage() {
  if (!isAdmin()) {
    currentPage = 'home'
    return homePage()
  }

  const [coachResult, adminResult] = await Promise.all([
    supabase.functions.invoke('create-staff-user', { body: { action: 'list_coaches' } }),
    supabase.functions.invoke('create-staff-user', { body: { action: 'list_admins' } })
  ])
  if (coachResult.error) throw new Error(coachResult.error.message || 'Coach accounts could not be loaded.')
  if (adminResult.error) throw new Error(adminResult.error.message || 'Administrator accounts could not be loaded.')
  if (coachResult.data?.error) throw new Error(coachResult.data.error)
  if (adminResult.data?.error) throw new Error(adminResult.data.error)

  const coaches = coachResult.data?.accounts || []
  const admins = adminResult.data?.accounts || []
  const accounts = staffAccountTab === 'admins' ? admins : coaches
  const roleLabel = staffAccountTab === 'admins' ? 'Administrator' : 'Coach'
  const activeCount = accounts.filter(account => account.is_active !== false).length

  return `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading">
        <h2>Staff Account Management</h2>
        <p class="muted">Manage administrator and coach accounts and portal access.</p>
      </div>
      <section class="activity-card staff-account-card">
        <h3>${icon('plus', 19)} Create Staff Account</h3>
        <form id="create-staff-account-form">
          <label>Full Name</label>
          <input id="staff-full-name" type="text" maxlength="100" placeholder="Enter staff member's full name" required>
          <label>Email Address</label>
          <input id="staff-email" type="email" maxlength="254" placeholder="name@example.com" required>
          <label>Account Role</label>
          <select id="staff-role" required>
            <option value="coach">Coach</option>
            <option value="admin">Administrator</option>
          </select>
          <p class="muted staff-account-note">A unique temporary password will be generated. Share it securely. New staff must change it on first login.</p>
          <button type="submit" class="primary-btn">Create Staff Account</button>
        </form>
      </section>

      <section class="activity-card staff-access-card">
        <div class="section-heading">
          <div>
            <h3>Staff Access Management</h3>
            <p class="muted">Deactivate access without deleting account records. Access can be restored later.</p>
          </div>
        </div>
        <div class="staff-account-tabs" role="tablist" aria-label="Staff account type">
          <button type="button" class="secondary-btn ${staffAccountTab === 'admins' ? 'active' : ''}" role="tab" aria-selected="${staffAccountTab === 'admins'}" data-action="staff-tab" data-tab="admins">Admins (${admins.length})</button>
          <button type="button" class="secondary-btn ${staffAccountTab === 'coaches' ? 'active' : ''}" role="tab" aria-selected="${staffAccountTab === 'coaches'}" data-action="staff-tab" data-tab="coaches">Coaches (${coaches.length})</button>
        </div>
        <div class="staff-access-summary">
          <strong>${roleLabel} Accounts</strong>
          <span class="muted">${activeCount} active · ${accounts.length - activeCount} inactive</span>
        </div>
        ${accounts.length ? `
          <div class="staff-access-list">
            ${accounts.map(account => {
              const isCurrentUser = account.id === user?.id
              const isInactive = account.is_active === false
              const roleAction = staffAccountTab === 'admins' ? 'admin' : 'coach'
              return `
                <article class="staff-access-row">
                  <div class="staff-access-details">
                    <strong>${esc(account.full_name || (staffAccountTab === 'admins' ? 'Unnamed administrator' : 'Unnamed coach'))}${isCurrentUser ? ' (You)' : ''}</strong>
                    <small>${esc(account.email || 'Email unavailable')}</small>
                    <span class="staff-access-status ${isInactive ? 'is-inactive' : 'is-active'}">${isInactive ? 'ACCESS DEACTIVATED' : 'ACCESS ACTIVE'}</span>
                  </div>
                  <div class="staff-access-actions">
                    ${isCurrentUser
                      ? '<span class="muted staff-current-account">Current account</span>'
                      : isInactive
                        ? `<button class="secondary-btn" data-action="restore-${roleAction}" data-user-id="${esc(account.id)}" data-name="${esc(account.full_name || account.email || 'this staff member')}">Restore Access</button>`
                        : `<button class="danger-btn" data-action="deactivate-${roleAction}" data-user-id="${esc(account.id)}" data-name="${esc(account.full_name || account.email || 'this staff member')}">Remove Access</button>`}
                  </div>
                </article>
              `
            }).join('')}
          </div>
        ` : `<div class="empty-state">No ${roleLabel.toLowerCase()} accounts found.</div>`}
      </section>
    </main>
  `
}

async function manageStaffAccess(userId, action, name, role) {
  if (!isAdmin()) throw new Error('Only administrators can manage staff access.')
  const verb = action.startsWith('deactivate_') ? 'deactivate access for' : 'restore access for'
  if (!confirm(`Are you sure you want to ${verb} ${name}?`)) return

  const { data, error } = await supabase.functions.invoke('create-staff-user', {
    body: { action, targetUserId: userId }
  })
  if (error) throw new Error(error.message || 'Staff access could not be updated.')
  if (data?.error) throw new Error(data.error)

  showMessage(action.startsWith('deactivate_')
    ? `${role} portal access has been deactivated.`
    : `${role} portal access has been restored.`)
  root.innerHTML = await staffAccountsPage()
}

async function createStaffAccount(event) {
  event.preventDefault()
  if (!isAdmin()) throw new Error('Only administrators can create staff accounts.')

  const fullName = document.querySelector('#staff-full-name').value.trim()
  const email = document.querySelector('#staff-email').value.trim().toLowerCase()
  const role = document.querySelector('#staff-role').value
  if (!fullName || !email || !['admin', 'coach'].includes(role)) {
    throw new Error('Please complete all staff account details.')
  }

  const { data, error } = await supabase.functions.invoke('create-staff-user', {
    body: { fullName, email, role }
  })
  if (error) throw new Error(error.message || 'The staff account could not be created.')
  if (data?.error) throw new Error(data.error)
  if (!data?.temporaryPassword) throw new Error('The account was created but no temporary password was returned. Check the Edge Function logs.')

  root.innerHTML = `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading"><h2>Staff Account Created</h2><p class="muted">Share these login details with the new staff member through a secure channel.</p></div>
      <section class="activity-card">
        <p><strong>Name:</strong> ${esc(fullName)}</p>
        <p><strong>Email:</strong> ${esc(email)}</p>
        <p><strong>Role:</strong> ${role === 'admin' ? 'Administrator' : 'Coach'}</p>
        <label>One-time temporary password</label>
        <div class="temporary-password-value">${esc(data.temporaryPassword)}</div>
        <button class="secondary-btn" data-action="copy-temp-password" data-password="${esc(data.temporaryPassword)}">Copy Temporary Password</button>
        <p class="muted staff-account-note">This password is shown only once. The staff member must create a new password on first login.</p>
        <button class="primary-btn" data-action="page" data-page="staff-accounts">Back to Staff Management</button>
      </section>
    </main>
  `
}

// PLACEHOLDERS

function placeholderPage(title, iconName, message) {
  return `
    ${header()}
    <main class="container">
      ${backButton()}
      <div class="page-heading"><h2>${icon(iconName, 25)} ${title}</h2></div>
      <div class="empty-state">${message}</div>
    </main>
  `
}

// TOURNAMENT PORTAL
const tournamentPortal = initTournamentPortal({
  supabase,
  root,
  getTeams: () => activeTeams(),
  getUser: () => user,
  getProfile: () => profile,
  canManage,
  visiblePlayers,
  header,
  backButton,
  icon,
  esc,
  formatDate,
  showMessage
})

const mediaPortal = initMediaPortal({
  supabase,
  root,
  getUser: () => user,
  getProfile: () => profile,
  getVisiblePlayers: () => visiblePlayers(),
  getTeams: () => activeTeams(),
  canManage,
  header,
  backButton,
  icon,
  esc,
  showMessage
})

const leagueStandingsPortal = initLeagueStandings({
  supabase,
  canManage: () => canManage() && profile?.role !== 'coach',
  esc,
  formatDate,
  showMessage
})

// RENDERING

async function render() {
  if (!user && currentPage === 'new-player-register') {
    root.innerHTML = playerRegistrationPortal.renderPublicPage()
    return
  }
  if (!user && currentPage === 'trial-register') {
    root.innerHTML = trialPortal.renderPublicPage()
    return
  }
  if (!user) return loginPage()

  try {
    if (profile?.must_change_password) {
      currentPage = 'password-change'
      return passwordChangePage()
    }

    if (currentPage === 'password-change') {
      return passwordChangePage()
    } else if (currentPage === 'staff-accounts') {
      if (!isAdmin()) {
        currentPage = 'home'
        root.innerHTML = homePage()
      } else {
        root.innerHTML = await staffAccountsPage()
      }
    } else if (currentPage === 'parent-management') {
      if (!isAdmin()) {
        currentPage = 'home'
        root.innerHTML = homePage()
      } else {
        root.innerHTML = await parentManagementPage()
      }
    } else if (currentPage === 'new-player-registrations') {
      if (!isAdmin()) { currentPage = 'home'; root.innerHTML = homePage() }
      else root.innerHTML = await playerRegistrationPortal.renderAdminPage()
    } else if (currentPage === 'masterclass-register') {
      if (profile?.role !== 'parent') { currentPage = 'home'; root.innerHTML = homePage() }
      else root.innerHTML = masterclassPortal.renderParentPage()
    } else if (currentPage === 'masterclass-my-applications') {
      if (profile?.role !== 'parent') { currentPage = 'home'; root.innerHTML = homePage() }
      else root.innerHTML = await masterclassPortal.renderParentApplications()
    } else if (currentPage === 'masterclass-applications') {
      if (!isAdmin()) { currentPage = 'home'; root.innerHTML = homePage() }
      else root.innerHTML = await masterclassPortal.renderAdminPage()
    } else if (currentPage === 'trial-applications') {
      if (!canManage()) {
        currentPage = 'home'
        root.innerHTML = homePage()
      } else {
        root.innerHTML = await trialPortal.renderAdminPage()
      }
    } else if (currentPage === 'home') {
      await loadTrainingSchedule()
      root.innerHTML = homePage()
    } else if (currentPage === 'roster') {
      root.innerHTML = rosterPage()
    } else if (currentPage === 'profile') {
      root.innerHTML = profilePage()
    } else if (currentPage === 'player') {
      root.innerHTML = playerPage()
    } else if (currentPage === 'team-management') {
      if (!isAdmin()) {
        currentPage = 'home'
        root.innerHTML = homePage()
      } else {
        root.innerHTML = await teamManagementPage()
      }
    } else if (currentPage === 'player-management') {
      root.innerHTML = playerManagementPage()
    } else if (currentPage === 'squad-management') {
      root.innerHTML = squadManagementPage()
    } else if (currentPage === 'attendance') {
      await attendancePage()
    } else if (currentPage === 'calendar') {
      await calendarPortal.renderCalendarPage()
    } else if (currentPage === 'fixtures') {
      await fixturesPage()
    } else if (currentPage === 'announcements') {
      await announcementsPage()
    } else if (currentPage === 'squads') {
      await squadsPage()
    } else if (currentPage === 'tournaments') {
      await tournamentPortal.renderTournamentPage()
    } else if (currentPage === 'league-standings') {
      root.innerHTML = await leagueStandingsPortal.render()
    } else if (currentPage === 'payment') {
      if (profile?.role === 'coach') {
        currentPage = 'home'
        root.innerHTML = homePage()
      } else {
        await paymentPortal.render()
      }
    } else if (currentPage === 'contact') {
      if (profile?.role !== 'parent') {
        currentPage = 'home'
        root.innerHTML = homePage()
      } else {
        root.innerHTML = contactPage()
      }
    } else if (currentPage === 'messages') {
      await messagingPortal.renderPage()
    } else if (currentPage === 'media') {
      await mediaPortal.render()
    } else {
      currentPage = 'home'
      root.innerHTML = homePage()
    }
  } catch (error) {
    console.error(error)
    root.innerHTML = `
      ${header()}
      <main class="container">
        <div class="empty-state">
          Something went wrong: ${esc(error.message)}
          <br>
          <small>Check that the required Supabase tables and permissions are available.</small>
        </div>
      </main>
    `
  }
}

// CLICK ACTIONS

root.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]')
  if (!target) return

  const action = target.dataset.action

  try {
    if (action === 'training-add') {
      if (!isAdmin()) return
      appendTrainingEditorRow(document.querySelector('#ga-training-editor-rows'))
    } else if (action === 'training-remove') {
      if (!isAdmin()) return
      const rows = document.querySelectorAll('.ga-training-edit-row')
      if (rows.length <= 1) return showMessage('Keep at least one training session.')
      target.closest('.ga-training-edit-row')?.remove()
    } else if (action === 'choose-parent') {
      loginType = 'parent'
      isSigningUp = false
      render()
    } else if (action === 'choose-staff') {
      loginType = 'staff'
      isSigningUp = false
      render()
    } else if (action === 'change-login') {
      loginType = null
      isSigningUp = false
      render()
    } else if (action === 'toggle-signup') {
      isSigningUp = !isSigningUp
      render()
    } else if (action === 'logout') {
      await logout()
    } else if (action === 'home') {
      currentPage = 'home'
      render()
    } else if (action === 'page') {
      currentPage = target.dataset.page
      render()
    } else if (action === 'match-media') {
      mediaPortal.setFixture(target.dataset.id)
      currentPage = 'media'
      await render()
    } else if (action === 'team') {
      selectedTeam = target.dataset.team
      currentPage = 'roster'
      render()
    } else if (action === 'player') {
      selectedPlayer = target.dataset.player
      currentPage = 'player'
      render()
    } else if (action === 'profile-back') {
      currentPage = 'profile'
      render()
    } else if (action === 'save-player') {
      await savePlayerProfile()
    } else if (action === 'edit-team') {
      await editTeam(target.dataset.id)
    } else if (action === 'link-syl-team') {
      await linkSylTeam(target.dataset.id)
    } else if (action === 'assign-team-coach') {
      await assignTeamCoach(target.dataset.id)
    } else if (action === 'archive-team') {
      await archiveTeam(target.dataset.id, target.dataset.name)
    } else if (action === 'restore-team') {
      await restoreTeam(target.dataset.id)
    } else if (action === 'edit-player') {
      await editPlayer(target.dataset.id)
    } else if (action === 'delete-player') {
      await deletePlayer(target.dataset.id, target.dataset.name)
    } else if (action === 'save-attendance') {
      await saveAttendance(target.dataset.player, target.dataset.activity)
    } else if (action === 'delete-activity') {
      await deleteActivity(target.dataset.activity, target.dataset.title)
    } else if (action === 'edit-fixture') {
      if (!canManage()) return
      editingFixtureId = target.dataset.id
      await fixturesPage()
      document.querySelector('#fixture-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (action === 'cancel-fixture-edit') {
      editingFixtureId = null
      await fixturesPage()
    } else if (action === 'delete-fixture') {
      await deleteFixture(target.dataset.id, target.dataset.opponent)
    } else if (action === 'past-fixtures-prev') {
      fixtureResultsPage = Math.max(1, fixtureResultsPage - 1)
      await fixturesPage(false)
    } else if (action === 'past-fixtures-next') {
      fixtureResultsPage += 1
      await fixturesPage(false)
    } else if (action === 'clear-fixture-search') {
      fixtureSearch = ''
      fixtureResultsPage = 1
      await fixturesPage(false)
    } else if (action === 'delete-announcement') {
      await deleteAnnouncement(target.dataset.id, target.dataset.title)
    } else if (action === 'save-squad') {
      await saveSquad(target.dataset.fixture)
    } else if (action === 'staff-tab') {
      staffAccountTab = target.dataset.tab === 'admins' ? 'admins' : 'coaches'
      root.innerHTML = await staffAccountsPage()
    } else if (action === 'deactivate-coach' || action === 'restore-coach') {
      const actionName = action === 'deactivate-coach' ? 'deactivate_coach' : 'restore_coach'
      await manageStaffAccess(target.dataset.userId, actionName, target.dataset.name || 'this coach', 'Coach')
    } else if (action === 'deactivate-admin' || action === 'restore-admin') {
      const actionName = action === 'deactivate-admin' ? 'deactivate_admin' : 'restore_admin'
      await manageStaffAccess(target.dataset.userId, actionName, target.dataset.name || 'this administrator', 'Administrator')
    } else if (action === 'unlink-parent-player') {
      await unlinkParentPlayer(target.dataset.parentId, target.dataset.playerId, target.dataset.parentName || 'this parent', target.dataset.playerName || 'this player')
    } else if (action === 'copy-temp-password') {
      await navigator.clipboard.writeText(target.dataset.password || '')
      showMessage('Temporary password copied.')
    }
  } catch (error) {
    console.error(error)
    showMessage(error.message || 'An unexpected error occurred.')
  }
})

// FIXTURE SEARCH
root.addEventListener('input', async event => {
  if (event.target.id !== 'fixture-search') return
  fixtureSearch = event.target.value
  fixtureResultsPage = 1
  const cursor = event.target.selectionStart
  await fixturesPage(false)
  const replacement = document.querySelector('#fixture-search')
  if (replacement) {
    replacement.focus()
    replacement.setSelectionRange(cursor, cursor)
  }
})

// SORT CONTROLS
root.addEventListener('change', event => {
  const sort = event.target.closest('[data-fixture-sort]')
  if (!sort) return
  if (sort.dataset.fixtureSort === 'upcoming') fixtureUpcomingSort = sort.value
  if (sort.dataset.fixtureSort === 'results') fixtureResultsSort = sort.value
  fixturesPage(false)
})

root.addEventListener('change', event => {
  if (event.target.id !== 'fixture-team') return
  const competitionSelect = document.querySelector('#fixture-syl-competition')
  if (!competitionSelect) return
  competitionSelect.innerHTML = sylCompetitionOptions('', event.target.value)
})

// FORM SUBMISSIONS

root.addEventListener('submit', async event => {
  const form = event.target

  if (form.id === 'ga-training-editor-form') {
    try {
      await saveTrainingSchedule(event)
    } catch (error) {
      event.preventDefault()
      showMessage(error.message || 'The training schedule could not be saved.')
    }
  } else if (form.id === 'change-password-form') {
    event.preventDefault()
    const newPassword = document.querySelector('#new-password').value
    const confirmPassword = document.querySelector('#confirm-password').value
    if (newPassword.length < 8) return showMessage('Please use a password with at least 8 characters.')
    if (newPassword !== confirmPassword) return showMessage('The passwords do not match.')
    try {
      await changeFirstLoginPassword(newPassword)
    } catch (error) {
      showMessage(error.message || 'Your password could not be updated.')
    }
  } else if (form.id === 'create-staff-account-form') {
    try {
      await createStaffAccount(event)
    } catch (error) {
      showMessage(error.message || 'The staff account could not be created.')
    }
  } else if (form.id === 'parent-link-form') {
    try {
      await saveParentPlayerLink(event)
    } catch (error) {
      showMessage(error.message || 'The parent and player could not be linked.')
    }
  } else if (form.id === 'login-form') {
    event.preventDefault()
    const email = document.querySelector('#email').value.trim()
    const password = document.querySelector('#password').value

    try {
      if (isSigningUp) {
        const name = document.querySelector('#full-name').value.trim()
        if (!name) return showMessage('Please enter your full name.')
        await createParentAccount(name, email, password)
      } else {
        await login(email, password)
      }
    } catch (error) {
      showMessage(error.message)
    }
  } else if (form.id === 'create-activity-form') {
    await createActivity(event)
  } else if (form.id === 'fixture-form') {
    await createFixture(event)
  } else if (form.id === 'announcement-form') {
    await createAnnouncement(event)
  } else if (form.id === 'create-team-form') {
    await createTeam(event)
  } else if (form.id === 'create-player-form') {
    await createPlayer(event)
  } else if (form.id === 'transfer-player-form') {
    await transferPlayer(event)
  }
})

// KEYBOARD ACCESSIBILITY FOR MENU CARDS

root.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') &&
      event.target.matches('.menu-card[role="button"]')) {
    event.preventDefault()
    event.target.click()
  }
})

// AUTH SESSION CHECK

async function startApp() {
  const { data, error } = await supabase.auth.getSession()

  if (error) {
    console.error(error)
    return loginPage()
  }

  if (data.session?.user) {
    user = data.session.user

    try {
      await loadProfile()
      if (profile.is_active === false) {
        await supabase.auth.signOut()
        user = null
        profile = null
        currentPage = 'login'
        loginType = null
      } else if (profile.must_change_password) {
        currentPage = 'password-change'
      } else {
        await refreshPortalData()
        currentPage = 'home'
      }
    } catch (err) {
      console.error(err)
      await supabase.auth.signOut()
      user = null
      profile = null
      currentPage = 'login'
    }
  }

  await render()
  if (user && currentPage === 'home') await notificationCenter.onLogin()
  await messagingPortal.onLogin()
}

startApp()