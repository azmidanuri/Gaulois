export function initMessagingPortal({ supabase, root, getUser, getProfile, esc, icon, header, showMessage, refreshNotifications, navigate }) {
  let inbox = []
  let directory = []
  let selectedId = null
  let selectedMessages = []
  let showDirectory = false
  let expandedDirectoryGroups = new Set()
  let loading = false
  let channel = null
  let lastLoadError = ''

  const currentUser = () => getUser()
  const currentProfile = () => getProfile()

  function formatTime(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    return date.toLocaleString('en-SG', {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
    })
  }

  function shortTime(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    return date.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' })
  }

  function selectedConversation() {
    return inbox.find(item => item.conversation_id === selectedId) || null
  }

  async function loadInbox() {
    const { data, error } = await supabase.rpc('ga_messaging_inbox')
    if (error) throw error
    inbox = data || []
    if (selectedId && !inbox.some(item => item.conversation_id === selectedId)) {
      selectedId = null
      selectedMessages = []
    }
    return inbox
  }

  async function loadMessages(conversationId) {
    const { data, error } = await supabase.rpc('ga_messaging_messages', {
      p_conversation_id: conversationId
    })
    if (error) throw error
    selectedMessages = data || []
    await supabase.rpc('ga_messaging_mark_read', { p_conversation_id: conversationId })
    return selectedMessages
  }

  async function loadDirectory() {
    const { data, error } = await supabase.rpc('ga_messaging_directory')
    if (error) throw error
    directory = data || []
    return directory
  }

  function startRealtime() {
    if (channel || !currentUser()) return
    channel = supabase
      .channel('ga-messaging-' + currentUser().id)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'ga_messages'
      }, async payload => {
        try {
          const conversationId = payload.new?.conversation_id || payload.old?.conversation_id
          if (selectedId && conversationId === selectedId) {
            await loadMessages(selectedId)
          }
          await loadInbox()
          if (refreshNotifications) await refreshNotifications()
          if (document.querySelector('[data-ga-messaging-page]')) {
            renderContent()
          }
        } catch (error) {
          console.warn('Messaging realtime refresh failed:', error.message)
        }
      })
      .subscribe()
  }

  async function stopRealtime() {
    if (channel) {
      await supabase.removeChannel(channel)
      channel = null
    }
  }

  function renderInboxList() {
    if (!inbox.length) {
      return '<div class="ga-message-empty"><strong>No conversations yet</strong><span>Start a private conversation with a parent, coach or academy administrator.</span></div>'
    }

    return inbox.map(item => {
      const active = item.conversation_id === selectedId
      const title = currentProfile()?.role === 'admin'
        ? (item.participant_names || 'Conversation')
        : (item.participant_names || 'Conversation')
      const preview = item.last_message || 'Conversation started'
      const unread = Number(item.unread_count || 0)
      const player = item.player_name
        ? '<small class="ga-message-player">' + esc(item.age_group || '') + ' · ' + esc(item.player_name) + '</small>'
        : '<small class="ga-message-player">' + (item.is_participant ? 'Private conversation' : 'Admin history view') + '</small>'

      return `
        <button type="button" class="ga-message-thread ${active ? 'active' : ''}" data-ga-message-action="select" data-id="${esc(item.conversation_id)}">
          <span class="ga-message-avatar">${icon('users', 19)}</span>
          <span class="ga-message-thread-copy">
            <strong>${esc(title)}</strong>
            ${player}
            <small class="ga-message-preview">${esc(preview)}</small>
          </span>
          <span class="ga-message-thread-meta">
            <small>${esc(shortTime(item.last_message_at))}</small>
            ${unread ? '<b class="ga-message-unread">' + unread + '</b>' : ''}
          </span>
        </button>
      `
    }).join('')
  }

  function renderDirectory() {
    if (!directory.length) {
      return '<div class="ga-message-empty"><strong>No contacts available</strong><span>There are no eligible contacts linked to your account or team assignments.</span></div>'
    }

    const renderContact = person => {
      const context = person.player_name
        ? '<small>' + esc(person.age_group || '') + ' · ' + esc(person.player_name) + '</small>'
        : '<small>' + esc(person.role === 'admin' ? 'Academy administrator' : person.role === 'coach' ? 'Coach' : 'Parent') + '</small>'
      return `
        <article class="ga-message-contact">
          <span class="ga-message-avatar">${icon(person.role === 'parent' ? 'users' : 'shield', 19)}</span>
          <span class="ga-message-contact-copy">
            <strong>${esc(person.full_name)}</strong>
            ${context}
          </span>
          <button type="button" class="secondary-btn ga-message-contact-button"
            data-ga-message-action="start"
            data-user-id="${esc(person.user_id)}"
            data-player-id="${esc(person.player_id || '')}">Message</button>
        </article>
      `
    }

    const staffView = ['admin', 'coach'].includes(currentProfile()?.role)
    if (!staffView) return directory.map(renderContact).join('')

    const groups = new Map()
    directory.forEach(person => {
      const team = person.team_name || person.team || person.age_group || 'Other contacts'
      if (!groups.has(team)) groups.set(team, [])
      groups.get(team).push(person)
    })

    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([team, people], index) => {
        const key = String(team)
        const expanded = expandedDirectoryGroups.has(key) || (groups.size === 1 && index === 0)
        return `
          <section class="ga-message-team-group">
            <button type="button" class="ga-message-team-heading" data-ga-message-action="toggle-team" data-team-key="${esc(key)}" aria-expanded="${expanded}">
              <span class="ga-message-team-heading-copy">
                <strong>${esc(team)}</strong>
                <small>${people.length} ${people.length === 1 ? 'contact' : 'contacts'}</small>
              </span>
              <span class="ga-message-team-chevron">${icon(expanded ? 'chevron-up' : 'chevron-down', 17)}</span>
            </button>
            ${expanded ? '<div class="ga-message-team-contacts">' + people.map(renderContact).join('') + '</div>' : ''}
          </section>
        `
      }).join('')
  }

  function renderConversation() {
    const conversation = selectedConversation()
    if (!conversation) {
      return '<div class="ga-message-empty ga-message-chat-empty"><span class="ga-message-empty-icon">' + icon('mail', 30) + '</span><strong>Select a conversation</strong><span>Choose a conversation on the left, or start a new one.</span></div>'
    }

    const messages = selectedMessages.map(message => {
      const mine = message.sender_id === currentUser()?.id
      return `
        <article class="ga-message-bubble-row ${mine ? 'mine' : 'theirs'}">
          <div class="ga-message-bubble">
            <small>${esc(mine ? 'You' : message.sender_name || message.sender_role || 'Member')}</small>
            <p>${esc(message.body)}</p>
            <time>${esc(formatTime(message.created_at))}</time>
          </div>
        </article>
      `
    }).join('')

    const canReply = Boolean(conversation.is_participant)
    const adminAudit = currentProfile()?.role === 'admin' && !canReply
      ? '<div class="ga-message-audit-note">' + icon('shield', 16) + '<span>Administrator history view. You can review this conversation, but only its participants can reply here.</span></div>'
      : ''

    return `
      <div class="ga-message-chat-heading">
        <div>
          <strong>${esc(conversation.participant_names || 'Conversation')}</strong>
          <small>${conversation.player_name ? esc(conversation.age_group || '') + ' · ' + esc(conversation.player_name) : 'Private direct message'}</small>
        </div>
        <span class="ga-message-private-label">${icon('shield', 14)} Private</span>
      </div>
      ${adminAudit}
      <div class="ga-message-history" id="ga-message-history">
        ${messages || '<div class="ga-message-empty"><span>No messages yet. Send the first message.</span></div>'}
      </div>
      ${canReply ? `
        <form class="ga-message-composer" id="ga-message-send-form">
          <textarea id="ga-message-body" maxlength="5000" rows="2" placeholder="Write a message..." required></textarea>
          <button class="primary-btn ga-message-send-button" type="submit" aria-label="Send message" title="Send message">${icon('arrow', 19)}</button>
        </form>
        <small class="ga-message-composer-hint">Private conversation · Up to 5,000 characters</small>
      ` : ''}
    `
  }

  function renderContent() {
    const profile = currentProfile()
    const unreadTotal = inbox.reduce((sum, item) => sum + Number(item.unread_count || 0), 0)
    const active = selectedConversation()
    const admin = profile?.role === 'admin'

    root.innerHTML = `
      ${header()}
      <main class="container ga-messaging-page" data-ga-messaging-page>
        <div class="ga-messaging-title-row">
          <div>
            <span class="ga-dashboard-eyebrow">GAULOIS AERION ACADEMY</span>
            <h1>Messages</h1>
            <p>Private conversations between parents and academy staff.</p>
          </div>
          <div class="ga-message-page-actions">
            <button type="button" class="secondary-btn ga-message-home-button" data-ga-message-action="home">${icon('back', 17)} Back to Homepage</button>
            <button type="button" class="primary-btn" data-ga-message-action="new">${icon('plus', 17)} New message</button>
          </div>
        </div>
        <div class="ga-message-summary">
          <span>${icon('mail', 18)} <strong>${inbox.length}</strong> conversations</span>
          <span>${icon('mail', 18)} <strong>${unreadTotal}</strong> unread</span>
          ${admin ? '<span class="ga-message-admin-tag">' + icon('shield', 15) + ' Academy-wide history access</span>' : ''}
        </div>
        ${lastLoadError ? '<div class="ga-message-error">' + esc(lastLoadError) + '</div>' : ''}
        <section class="ga-message-workspace ${showDirectory ? 'directory-open' : ''} ${active ? 'conversation-open' : ''}">
          <aside class="ga-message-sidebar">
            ${showDirectory ? `
              <div class="ga-message-sidebar-heading">
                <div><strong>New conversation</strong><small>Eligible academy contacts</small></div>
                <button type="button" class="ga-message-close" data-ga-message-action="close-directory" aria-label="Close">${icon('back', 17)}</button>
              </div>
              <div class="ga-message-contact-list">${renderDirectory()}</div>
            ` : `
              <div class="ga-message-sidebar-heading">
                <div><strong>Inbox</strong><small>${admin ? 'All academy conversations' : 'Your private conversations'}</small></div>
                <button type="button" class="ga-message-refresh" data-ga-message-action="refresh" aria-label="Refresh inbox">${icon('calendar', 17)}</button>
              </div>
              <div class="ga-message-thread-list">${renderInboxList()}</div>
            `}
          </aside>
          <section class="ga-message-chat-panel">
            ${active ? '<button type="button" class="ga-message-mobile-back" data-ga-message-action="back">' + icon('back', 16) + ' Inbox</button>' : ''}
            ${renderConversation()}
          </section>
        </section>
        <p class="ga-message-privacy-footnote">${icon('shield', 14)} Parents see only their own conversations. Coaches are limited to their assigned teams. Administrators can review academy-wide message history.</p>
      </main>
    `
    const history = document.querySelector('#ga-message-history')
    if (history) history.scrollTop = history.scrollHeight
  }

  async function renderPage() {
    loading = true
    lastLoadError = ''
    try {
      await loadInbox()
      startRealtime()
      if (selectedId) await loadMessages(selectedId)
      renderContent()
    } catch (error) {
      lastLoadError = error.message || 'Messages could not be loaded.'
      renderContent()
    } finally {
      loading = false
    }
  }

  async function openConversation(conversationId) {
    selectedId = conversationId
    showDirectory = false
    await loadMessages(conversationId)
    await loadInbox()
    if (refreshNotifications) await refreshNotifications()
    renderContent()
  }

  root.addEventListener('click', async event => {
    const target = event.target.closest('[data-ga-message-action]')
    if (!target) return
    const action = target.dataset.gaMessageAction
    try {
      if (action === 'home') {
        if (navigate) await navigate('home')
      } else if (action === 'new') {
        await loadDirectory()
        showDirectory = true
        renderContent()
      } else if (action === 'toggle-team') {
        const key = target.dataset.teamKey
        if (expandedDirectoryGroups.has(key)) expandedDirectoryGroups.delete(key)
        else expandedDirectoryGroups.add(key)
        renderContent()
      } else if (action === 'close-directory') {
        showDirectory = false
        renderContent()
      } else if (action === 'refresh') {
        await loadInbox()
        renderContent()
      } else if (action === 'select') {
        await openConversation(target.dataset.id)
      } else if (action === 'back') {
        selectedId = null
        selectedMessages = []
        renderContent()
      } else if (action === 'start') {
        const { data, error } = await supabase.rpc('ga_messaging_start_conversation', {
          p_target_user_id: target.dataset.userId,
          p_player_id: target.dataset.playerId || null
        })
        if (error) throw error
        selectedId = data
        showDirectory = false
        await loadMessages(selectedId)
        await loadInbox()
        renderContent()
      }
    } catch (error) {
      showMessage(error.message || 'The messaging action could not be completed.')
    }
  })

  root.addEventListener('submit', async event => {
    if (event.target.id !== 'ga-message-send-form') return
    event.preventDefault()
    const input = document.querySelector('#ga-message-body')
    const body = input?.value?.trim()
    if (!body || !selectedId) return
    const button = event.target.querySelector('button[type="submit"]')
    if (button) button.disabled = true
    try {
      const { error } = await supabase.rpc('ga_messaging_send_message', {
        p_conversation_id: selectedId,
        p_body: body
      })
      if (error) throw error
      await loadMessages(selectedId)
      await loadInbox()
      renderContent()
    } catch (error) {
      showMessage(error.message || 'Your message could not be sent.')
      if (button) button.disabled = false
    }
  })

  return {
    renderPage,
    onLogin: startRealtime,
    onLogout: stopRealtime,
    onLogin: startRealtime
  }
}
