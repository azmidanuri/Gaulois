export function initNotificationCenter({
  supabase, root, getUser, getProfile, getPlayers, getLinkedPlayers, getTeams, navigate
}) {
  let pendingItems = []
  let announcements = []
  let unreadAnnouncements = []
  let invoiceNotifications = []
  let unreadInvoiceNotifications = []
  let unreadMessages = 0
  let readAnnouncementIds = new Set()
  let panelOpen = false
  let activeTab = 'current'

  function esc(value = '') {
    return String(value).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c])
  }

  function today() {
    const d = new Date()
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0')
  }

  function dateLabel(value) {
    if (!value) return ''
    const d = new Date(value + 'T00:00:00')
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-SG', {
      day: 'numeric', month: 'short', year: 'numeric'
    })
  }

  function timeLabel(value) {
    if (!value) return ''
    const parts = String(value).split(':')
    const d = new Date()
    d.setHours(Number(parts[0]), Number(parts[1] || 0), 0, 0)
    return d.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' })
  }

  function sessionKey() {
    const user = getUser()
    return user ? 'ga-notification-popup:' + user.id : null
  }

  async function relevantTeamNames(profile, user, teams) {
    if (profile?.role === 'admin') {
      return teams.filter(t => t.is_active !== false).map(t => t.name)
    }
    if (profile?.role === 'coach') {
      const { data, error } = await supabase
        .from('team_coaches')
        .select('team_id')
        .eq('coach_user_id', user.id)
      if (error) throw error
      const assignedIds = new Set((data || []).map(row => row.team_id))
      return teams.filter(t => t.is_active !== false && assignedIds.has(t.id)).map(t => t.name)
    }
    return [...new Set((getLinkedPlayers() || []).map(p => p.age_group).filter(Boolean))]
  }

  async function loadNotifications() {
    const user = getUser()
    const profile = getProfile()
    if (!user || !profile) return

    try {
      const teams = getTeams() || []
      const teamNames = await relevantTeamNames(profile, user, teams)
      let players = []

      if (profile.role === 'parent') {
        players = (getLinkedPlayers() || []).slice()
      } else if (profile.role === 'coach') {
        players = (getPlayers() || []).filter(p => teamNames.includes(p.age_group))
      } else if (profile.role === 'admin') {
        players = (getPlayers() || []).slice()
      }

      const { data: activityRows, error: activityError } = await supabase
        .from('activities')
        .select('id,title,activity_type,activity_date,start_time,age_group,is_published')
        .eq('is_published', true)
        .gte('activity_date', today())
        .order('activity_date', { ascending: true })
      if (activityError) throw activityError

      const activities = (activityRows || []).filter(a =>
        profile.role === 'admin' || !a.age_group || teamNames.includes(a.age_group)
      )
      const playerIds = players.map(p => p.id)
      const activityIds = activities.map(a => a.id)
      let responseRows = []

      if (playerIds.length && activityIds.length) {
        const { data, error } = await supabase.from('responses')
          .select('activity_id,player_id,answer')
          .in('activity_id', activityIds)
          .in('player_id', playerIds)
        if (error) throw error
        responseRows = data || []
      }

      const responseMap = new Map()
      responseRows.forEach(r => responseMap.set(r.activity_id + ':' + r.player_id, r))

      const nextPending = []
      activities.forEach(activity => {
        const eligible = players.filter(p => !activity.age_group || p.age_group === activity.age_group)
        const outstanding = eligible.filter(p => {
          const response = responseMap.get(activity.id + ':' + p.id)
          return !response || response.answer === 'unsure'
        })
        if (!outstanding.length) return

        if (profile.role === 'parent') {
          outstanding.forEach(player => nextPending.push({
            id: activity.id + ':' + player.id,
            kind: 'pending',
            title: 'Attendance response needed',
            body: player.name + ' · ' + activity.title,
            meta: (activity.age_group || 'Academy') + ' · ' + dateLabel(activity.activity_date) +
              (activity.start_time ? ' · ' + timeLabel(activity.start_time) : '')
          }))
        } else {
          nextPending.push({
            id: activity.id,
            kind: 'pending',
            title: 'Outstanding attendance responses',
            body: (activity.age_group || 'All teams') + ' · ' + outstanding.length +
              (outstanding.length === 1 ? ' player needs' : ' players need') + ' to respond',
            meta: activity.title + ' · ' + dateLabel(activity.activity_date)
          })
        }
      })

      const { data: announcementRows, error: announcementError } = await supabase
        .from('announcements')
        .select('id,title,body,age_group,created_at,is_published')
        .eq('is_published', true)
        .order('created_at', { ascending: false })
      if (announcementError) throw announcementError

      const visibleAnnouncements = (announcementRows || []).filter(a =>
        profile.role === 'admin' || !a.age_group || teamNames.includes(a.age_group)
      )

      const { data: readRows, error: readError } = await supabase
        .from('announcement_reads')
        .select('announcement_id,read_at')
        .eq('user_id', user.id)
      if (readError) throw readError

      readAnnouncementIds = new Set((readRows || []).map(r => r.announcement_id))
      announcements = visibleAnnouncements.map(a => ({
        ...a, isRead: readAnnouncementIds.has(a.id)
      }))
      unreadAnnouncements = announcements.filter(a => !a.isRead)

      if (profile.role === 'parent') {
        const { data: invoiceRows, error: invoiceNotificationError } = await supabase
          .from('ga_user_notifications')
          .select('id,notification_type,title,body,related_id,created_at,read_at')
          .eq('notification_type', 'invoice_issued')
          .order('created_at', { ascending: false })
          .limit(50)
        if (invoiceNotificationError) throw invoiceNotificationError
        invoiceNotifications = (invoiceRows || []).map(row => ({
          ...row,
          kind: 'invoice',
          isRead: Boolean(row.read_at)
        }))
        unreadInvoiceNotifications = invoiceNotifications.filter(row => !row.isRead)
      } else {
        invoiceNotifications = []
        unreadInvoiceNotifications = []
      }
      try {
        const { data: messageRows, error: messageError } = await supabase.rpc('ga_messaging_inbox')
        if (messageError) throw messageError
        unreadMessages = (messageRows || []).reduce((sum, row) => sum + Number(row.unread_count || 0), 0)
      } catch (messageError) {
        // Keep existing notifications working before the messaging migration is applied.
        unreadMessages = 0
        console.warn('Direct-message notifications are not available yet:', messageError.message)
      }
      pendingItems = nextPending
    } catch (error) {
      console.error('Notifications could not be loaded:', error)
      pendingItems = []
      unreadAnnouncements = []
      invoiceNotifications = []
      unreadInvoiceNotifications = []
    }

    updateBell()
  }

  function updateBell() {
    const count = pendingItems.length + unreadAnnouncements.length + unreadInvoiceNotifications.length + unreadMessages
    const button = root.querySelector('.notification-bell')
    const badge = root.querySelector('.notification-count')
    if (button) button.setAttribute('aria-label', count
      ? 'Notifications, ' + count + ' new or pending items' : 'Notifications')
    if (badge) {
      badge.textContent = count > 99 ? '99+' : String(count)
      badge.hidden = count === 0
    }
  }

  function headerButton() {
    const count = pendingItems.length + unreadAnnouncements.length + unreadInvoiceNotifications.length + unreadMessages
    return '<button type="button" class="notification-bell" data-notification-action="toggle" aria-label="Notifications">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>' +
      '<span class="notification-count"' + (count ? '' : ' hidden') + '>' +
      (count > 99 ? '99+' : String(count)) + '</span></button>'
  }

  function card(item, history = false) {
    const announcement = item.kind === 'announcement'
    const invoice = item.kind === 'invoice'
    const messages = item.kind === 'messages'
    const meta = announcement || invoice
      ? dateLabel((item.created_at || '').slice(0, 10))
      : item.meta
    const status = messages
      ? '<span class="notification-status is-new">New</span>'
      : announcement || invoice
        ? (item.isRead
            ? '<span class="notification-status is-read">Read</span>'
            : '<span class="notification-status is-new">New</span>')
        : '<span class="notification-status is-pending">Pending</span>'
    const action = messages ? 'open-messages' : announcement ? 'open-announcement' : invoice ? 'open-invoice' : 'open-pending'
    const iconClass = messages ? 'message' : announcement ? 'announcement' : invoice ? 'invoice' : 'pending'
    const iconText = messages ? '✉' : announcement ? '!' : invoice ? '

    return '<button type="button" class="notification-item" data-notification-action="' + action +
      '" data-id="' + esc(item.id) + '">' +
      '<span class="notification-item-icon ' + iconClass + '">' + iconText + '</span>' +
      '<span class="notification-item-copy"><strong>' + esc(item.title) + '</strong>' +
      '<span>' + esc(item.body) + '</span><small>' +
      esc(category) + (meta ? ' · ' + esc(meta) : '') + '</small></span>' +
      (history ? status : '') + '</button>'
  }

  function currentItems() {
    return pendingItems.map(p => ({ ...p, kind: 'pending' })).concat(
      unreadAnnouncements.map(a => ({ ...a, kind: 'announcement' })),
      unreadInvoiceNotifications.map(n => ({ ...n, kind: 'invoice' })),
      ...(unreadMessages ? [{ id: 'messages', kind: 'messages', title: 'New direct messages', body: unreadMessages + ' unread message' + (unreadMessages === 1 ? '' : 's'), meta: 'Open your private inbox' }] : [])
    )
  }

  function removeLayer() {
    root.querySelectorAll('.notification-layer').forEach(el => el.remove())
    panelOpen = false
  }

  function renderPanel() {
    removeLayer()
    panelOpen = true
    const current = currentItems()
    const historyItems = announcements.map(a => ({ ...a, kind: 'announcement' }))
      .concat(invoiceNotifications.map(n => ({ ...n, kind: 'invoice' })))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 60)
    const history = historyItems.length
      ? historyItems.map(item => card(item, true)).join('')
      : '<div class="notification-empty">No notification history yet.</div>'
    const active = current.length
      ? current.map(item => card(item)).join('')
      : '<div class="notification-empty">You are all caught up. No pending items or new announcements.</div>'

    root.insertAdjacentHTML('beforeend',
      '<div class="notification-layer notification-panel-layer">' +
        '<button class="notification-backdrop" data-notification-action="close" aria-label="Close notifications"></button>' +
        '<section class="notification-panel" role="dialog" aria-modal="true" aria-label="Notifications">' +
          '<div class="notification-panel-heading"><div><span class="notification-eyebrow">GAULOIS AERION ACADEMY</span>' +
            '<h2>Notifications</h2></div><button type="button" class="notification-close" data-notification-action="close" aria-label="Close">×</button></div>' +
          '<div class="notification-tabs">' +
            '<button type="button" class="' + (activeTab === 'current' ? 'active' : '') + '" data-notification-action="tab-current">Current</button>' +
            '<button type="button" class="' + (activeTab === 'history' ? 'active' : '') + '" data-notification-action="tab-history">History</button>' +
          '</div><div class="notification-list">' + (activeTab === 'history' ? history : active) + '</div>' +
          '<div class="notification-panel-footer"><small>Invoice notifications remain in your history. Pending attendance items disappear once responses are submitted.</small></div>' +
        '</section></div>'
    )
    updateBell()
  }

  function renderPopup() {
    const items = currentItems()
    if (!items.length) return
    removeLayer()
    root.insertAdjacentHTML('beforeend',
      '<div class="notification-layer notification-popup-layer">' +
        '<button class="notification-backdrop" data-notification-action="dismiss" aria-label="Dismiss notifications"></button>' +
        '<section class="notification-popup" role="dialog" aria-modal="true" aria-labelledby="notification-popup-title">' +
          '<div class="notification-popup-heading"><span class="notification-eyebrow">GAULOIS AERION ACADEMY</span>' +
            '<h2 id="notification-popup-title">You have updates</h2><p>Here are the items that need your attention.</p></div>' +
          '<div class="notification-list">' + items.map(item => card(item)).join('') + '</div>' +
          '<div class="notification-popup-actions"><button type="button" class="notification-dismiss" data-notification-action="dismiss">Dismiss</button>' +
            '<button type="button" class="notification-view-all" data-notification-action="view-all">View notifications</button></div>' +
        '</section></div>'
    )
  }

  async function markAnnouncementRead(id) {
    const user = getUser()
    if (!user || readAnnouncementIds.has(id)) return
    const { error } = await supabase.from('announcement_reads').insert({
      user_id: user.id,
      announcement_id: id
    })
    if (error && error.code !== '23505') {
      console.error('Announcement read status could not be saved:', error.message)
    }
    readAnnouncementIds.add(id)
  }

  async function markInvoiceRead(id) {
    const user = getUser()
    if (!user) return
    const { error } = await supabase.from('ga_user_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .is('read_at', null)
    if (error) throw error
    invoiceNotifications = invoiceNotifications.map(item =>
      item.id === id ? { ...item, isRead: true, read_at: new Date().toISOString() } : item
    )
    unreadInvoiceNotifications = invoiceNotifications.filter(item => !item.isRead)
  }

  async function handleAction(event) {
    const target = event.target.closest('[data-notification-action]')
    if (!target) return
    const action = target.dataset.notificationAction

    if (action === 'toggle') {
      if (panelOpen) return removeLayer()
      await loadNotifications()
      activeTab = 'current'
      renderPanel()
    } else if (action === 'close' || action === 'dismiss') {
      removeLayer()
    } else if (action === 'tab-current' || action === 'tab-history') {
      activeTab = action === 'tab-history' ? 'history' : 'current'
      await loadNotifications()
      renderPanel()
    } else if (action === 'view-all') {
      await loadNotifications()
      activeTab = 'current'
      renderPanel()
    } else if (action === 'open-pending') {
      removeLayer()
      await navigate('attendance')
    } else if (action === 'open-announcement') {
      await markAnnouncementRead(target.dataset.id)
      await loadNotifications()
      removeLayer()
      await navigate('announcements')
    } else if (action === 'open-invoice') {
      await markInvoiceRead(target.dataset.id)
      await loadNotifications()
      removeLayer()
      await navigate('payments')
    } else if (action === 'open-messages') {
      removeLayer()
      await navigate('messages')
    }
  }

  root.addEventListener('click', event => {
    handleAction(event).catch(error => console.error('Notification action failed:', error))
  })

  async function onLogin() {
    const user = getUser()
    if (!user || !getProfile()) return
    const key = sessionKey()
    try {
      if (key && sessionStorage.getItem(key)) return
    } catch (error) {}

    await loadNotifications()
    try {
      if (key) sessionStorage.setItem(key, 'shown')
    } catch (error) {}

    if (pendingItems.length || unreadAnnouncements.length || unreadInvoiceNotifications.length || unreadMessages) renderPopup()
  }

  function onLogout() {
    const key = sessionKey()
    try {
      if (key) sessionStorage.removeItem(key)
    } catch (error) {}
    removeLayer()
    pendingItems = []
    announcements = []
    unreadAnnouncements = []
    invoiceNotifications = []
    unreadInvoiceNotifications = []
    unreadMessages = 0
    readAnnouncementIds = new Set()
    updateBell()
  }

  return { headerButton, onLogin, onLogout, refresh: loadNotifications }
}
 : '✓'
    const category = messages ? 'Private direct messages' : announcement
      ? (item.age_group || 'All academy teams')
      : invoice ? 'Payment · Invoice issued' : 'Action required'

    return '<button type="button" class="notification-item" data-notification-action="' + action +
      '" data-id="' + esc(item.id) + '">' +
      '<span class="notification-item-icon ' + iconClass + '">' + iconText + '</span>' +
      '<span class="notification-item-copy"><strong>' + esc(item.title) + '</strong>' +
      '<span>' + esc(item.body) + '</span><small>' +
      esc(category) + (meta ? ' · ' + esc(meta) : '') + '</small></span>' +
      (history ? status : '') + '</button>'
  }

  function currentItems() {
    return pendingItems.map(p => ({ ...p, kind: 'pending' })).concat(
      unreadAnnouncements.map(a => ({ ...a, kind: 'announcement' })),
      unreadInvoiceNotifications.map(n => ({ ...n, kind: 'invoice' }))
    )
  }

  function removeLayer() {
    root.querySelectorAll('.notification-layer').forEach(el => el.remove())
    panelOpen = false
  }

  function renderPanel() {
    removeLayer()
    panelOpen = true
    const current = currentItems()
    const historyItems = announcements.map(a => ({ ...a, kind: 'announcement' }))
      .concat(invoiceNotifications.map(n => ({ ...n, kind: 'invoice' })))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 60)
    const history = historyItems.length
      ? historyItems.map(item => card(item, true)).join('')
      : '<div class="notification-empty">No notification history yet.</div>'
    const active = current.length
      ? current.map(item => card(item)).join('')
      : '<div class="notification-empty">You are all caught up. No pending items or new announcements.</div>'

    root.insertAdjacentHTML('beforeend',
      '<div class="notification-layer notification-panel-layer">' +
        '<button class="notification-backdrop" data-notification-action="close" aria-label="Close notifications"></button>' +
        '<section class="notification-panel" role="dialog" aria-modal="true" aria-label="Notifications">' +
          '<div class="notification-panel-heading"><div><span class="notification-eyebrow">GAULOIS AERION ACADEMY</span>' +
            '<h2>Notifications</h2></div><button type="button" class="notification-close" data-notification-action="close" aria-label="Close">×</button></div>' +
          '<div class="notification-tabs">' +
            '<button type="button" class="' + (activeTab === 'current' ? 'active' : '') + '" data-notification-action="tab-current">Current</button>' +
            '<button type="button" class="' + (activeTab === 'history' ? 'active' : '') + '" data-notification-action="tab-history">History</button>' +
          '</div><div class="notification-list">' + (activeTab === 'history' ? history : active) + '</div>' +
          '<div class="notification-panel-footer"><small>Invoice notifications remain in your history. Pending attendance items disappear once responses are submitted.</small></div>' +
        '</section></div>'
    )
    updateBell()
  }

  function renderPopup() {
    const items = currentItems()
    if (!items.length) return
    removeLayer()
    root.insertAdjacentHTML('beforeend',
      '<div class="notification-layer notification-popup-layer">' +
        '<button class="notification-backdrop" data-notification-action="dismiss" aria-label="Dismiss notifications"></button>' +
        '<section class="notification-popup" role="dialog" aria-modal="true" aria-labelledby="notification-popup-title">' +
          '<div class="notification-popup-heading"><span class="notification-eyebrow">GAULOIS AERION ACADEMY</span>' +
            '<h2 id="notification-popup-title">You have updates</h2><p>Here are the items that need your attention.</p></div>' +
          '<div class="notification-list">' + items.map(item => card(item)).join('') + '</div>' +
          '<div class="notification-popup-actions"><button type="button" class="notification-dismiss" data-notification-action="dismiss">Dismiss</button>' +
            '<button type="button" class="notification-view-all" data-notification-action="view-all">View notifications</button></div>' +
        '</section></div>'
    )
  }

  async function markAnnouncementRead(id) {
    const user = getUser()
    if (!user || readAnnouncementIds.has(id)) return
    const { error } = await supabase.from('announcement_reads').insert({
      user_id: user.id,
      announcement_id: id
    })
    if (error && error.code !== '23505') {
      console.error('Announcement read status could not be saved:', error.message)
    }
    readAnnouncementIds.add(id)
  }

  async function markInvoiceRead(id) {
    const user = getUser()
    if (!user) return
    const { error } = await supabase.from('ga_user_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .is('read_at', null)
    if (error) throw error
    invoiceNotifications = invoiceNotifications.map(item =>
      item.id === id ? { ...item, isRead: true, read_at: new Date().toISOString() } : item
    )
    unreadInvoiceNotifications = invoiceNotifications.filter(item => !item.isRead)
  }

  async function handleAction(event) {
    const target = event.target.closest('[data-notification-action]')
    if (!target) return
    const action = target.dataset.notificationAction

    if (action === 'toggle') {
      if (panelOpen) return removeLayer()
      await loadNotifications()
      activeTab = 'current'
      renderPanel()
    } else if (action === 'close' || action === 'dismiss') {
      removeLayer()
    } else if (action === 'tab-current' || action === 'tab-history') {
      activeTab = action === 'tab-history' ? 'history' : 'current'
      await loadNotifications()
      renderPanel()
    } else if (action === 'view-all') {
      await loadNotifications()
      activeTab = 'current'
      renderPanel()
    } else if (action === 'open-pending') {
      removeLayer()
      await navigate('attendance')
    } else if (action === 'open-announcement') {
      await markAnnouncementRead(target.dataset.id)
      await loadNotifications()
      removeLayer()
      await navigate('announcements')
    } else if (action === 'open-invoice') {
      await markInvoiceRead(target.dataset.id)
      await loadNotifications()
      removeLayer()
      await navigate('payments')
    }
  }

  root.addEventListener('click', event => {
    handleAction(event).catch(error => console.error('Notification action failed:', error))
  })

  async function onLogin() {
    const user = getUser()
    if (!user || !getProfile()) return
    const key = sessionKey()
    try {
      if (key && sessionStorage.getItem(key)) return
    } catch (error) {}

    await loadNotifications()
    try {
      if (key) sessionStorage.setItem(key, 'shown')
    } catch (error) {}

    if (pendingItems.length || unreadAnnouncements.length || unreadInvoiceNotifications.length) renderPopup()
  }

  function onLogout() {
    const key = sessionKey()
    try {
      if (key) sessionStorage.removeItem(key)
    } catch (error) {}
    removeLayer()
    pendingItems = []
    announcements = []
    unreadAnnouncements = []
    invoiceNotifications = []
    unreadInvoiceNotifications = []
    readAnnouncementIds = new Set()
    updateBell()
  }

  return { headerButton, onLogin, onLogout, refresh: loadNotifications }
}
