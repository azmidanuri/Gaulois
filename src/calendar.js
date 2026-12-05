export function initCalendarPortal({ supabase, root, getUser, getProfile, getTeams, visiblePlayers, canManage, header, backButton, icon, esc, formatDate, formatTime, showMessage }) {
  let events = []
  let cursor = new Date()
  let view = 'month'
  let teamFilter = 'all'
  let selectedDate = null
  let editingId = null
  let calendarTableReady = true

  const pad = n => String(n).padStart(2, '0')
  const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  const parse = value => {
    const p = String(value || '').slice(0, 10).split('-').map(Number)
    return new Date(p[0] || 2000, (p[1] || 1) - 1, p[2] || 1)
  }
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
  const profile = () => getProfile()
  const staff = () => canManage()
  const groups = () => [...new Set((visiblePlayers() || []).map(p => p.age_group).filter(Boolean))]

  function label(type) {
    return ({ training: 'Training', match: 'Match', fixture: 'Match', tournament: 'Tournament', deadline: 'Registration deadline', holiday: 'Holiday / Closure', academy_event: 'Academy event' })[type] || 'Academy event'
  }

  function push(list, item) {
    if (item && item.startDate) list.push({ ...item, endDate: item.endDate || item.startDate })
  }

  async function load() {
    const results = await Promise.all([
      supabase.from('activities').select('*').order('activity_date'),
      supabase.from('fixtures').select('*').order('fixture_date'),
      supabase.from('tournaments').select('*').order('start_date'),
      supabase.from('calendar_events').select('*').order('event_date')
    ])
    results.forEach((r, index) => {
      if (r.error && !(index === 3 && r.error.code === '42P01')) throw r.error
    })
    calendarTableReady = !results[3].error
    let activities = results[0].data || []
    let fixtures = results[1].data || []
    let tournaments = results[2].data || []
    const custom = results[3].error ? [] : (results[3].data || [])
    if (profile()?.role === 'parent') {
      activities = activities.filter(x => x.is_published === true)
      fixtures = fixtures.filter(x => x.is_published === true)
      tournaments = tournaments.filter(x => ['published', 'closed', 'completed'].includes(x.status))
    }
    let tournamentGroups = []
    if (tournaments.length) {
      const r = await supabase.from('tournament_age_groups').select('tournament_id,age_group').in('tournament_id', tournaments.map(x => x.id))
      if (r.error) throw r.error
      tournamentGroups = r.data || []
    }
    const allowed = groups()
    const next = []
    activities.forEach(x => {
      if (x.age_group && allowed.length && !allowed.includes(x.age_group)) return
      push(next, { id: 'activity-' + x.id, source: 'activity', title: x.title || 'Activity', type: x.activity_type === 'match' ? 'match' : 'training', startDate: x.activity_date, startTime: x.start_time, ageGroup: x.age_group, venue: x.venue, description: '', allDay: false })
    })
    fixtures.forEach(x => {
      if (x.age_group && allowed.length && !allowed.includes(x.age_group)) return
      push(next, { id: 'fixture-' + x.id, source: 'fixture', title: (x.age_group || 'Academy') + ' vs ' + (x.opponent || 'Opponent'), type: 'fixture', startDate: x.fixture_date, startTime: x.kick_off, ageGroup: x.age_group, venue: x.venue, description: [x.competition, x.home_away, x.home_score != null && x.away_score != null ? 'Result: ' + x.home_score + '–' + x.away_score : ''].filter(Boolean).join(' · '), allDay: false })
    })
    tournaments.forEach(x => {
      const tg = tournamentGroups.filter(g => String(g.tournament_id) === String(x.id)).map(g => g.age_group)
      if (tg.length && allowed.length && !tg.some(g => allowed.includes(g))) return
      push(next, { id: 'tournament-' + x.id, source: 'tournament', title: x.name, type: 'tournament', startDate: x.start_date, endDate: x.end_date, ageGroup: tg.join(', '), venue: x.location, description: x.description, allDay: true })
      if (x.registration_deadline) push(next, { id: 'deadline-' + x.id, source: 'deadline', title: (x.name || 'Tournament') + ' registration deadline', type: 'deadline', startDate: x.registration_deadline, ageGroup: tg.join(', '), description: 'Last day to register interest.', allDay: true })
    })
    custom.forEach(x => push(next, { id: 'custom-' + x.id, source: 'custom', sourceId: x.id, title: x.title, type: x.event_type, startDate: x.event_date, endDate: x.end_date, startTime: x.start_time, endTime: x.end_time, ageGroup: x.age_group, venue: x.venue, description: x.description, allDay: x.all_day, editable: true, published: x.is_published === true }))
    events = next.sort((a, b) => (a.startDate + (a.startTime || '')).localeCompare(b.startDate + (b.startTime || '')))
  }

  function shown() {
    return events.filter(x => teamFilter === 'all' || !x.ageGroup || String(x.ageGroup).split(', ').includes(teamFilter))
  }
  function occurs(x, d) { const k = key(d); return x.startDate <= k && x.endDate >= k }
  function when(x) { return x.allDay || !x.startTime ? 'All day' : formatTime(x.startTime) }

  function pill(x) {
    return '<button type="button" class="academy-calendar-event calendar-type-' + esc(x.type) + '" data-calendar="event" data-id="' + esc(x.id) + '">' +
      '<span class="calendar-event-dot"></span><span class="calendar-event-copy"><strong>' + esc(x.title) + '</strong><small>' + esc(when(x)) + (x.ageGroup ? ' · ' + esc(x.ageGroup) : '') + '</small></span></button>'
  }

  function detail(x) {
    return '<article class="calendar-detail-card"><span class="calendar-type-label calendar-type-' + esc(x.type) + '">' + esc(label(x.type)) + '</span><h3>' + esc(x.title) + '</h3>' +
      '<p>' + formatDate(x.startDate) + (x.endDate !== x.startDate ? ' – ' + formatDate(x.endDate) : '') + '</p>' +
      (!x.allDay && x.startTime ? '<p>' + esc(when(x)) + (x.endTime ? ' – ' + esc(formatTime(x.endTime)) : '') + '</p>' : '') +
      (x.ageGroup ? '<p>' + esc(x.ageGroup) + '</p>' : '') + (x.venue ? '<p>' + esc(x.venue) + '</p>' : '') +
      (x.description ? '<p>' + esc(x.description) + '</p>' : '') +
      (x.editable && staff() ? '<div class="calendar-detail-actions"><button class="secondary-btn" data-calendar="edit" data-id="' + esc(x.id) + '">Edit</button><button class="delete-btn" data-calendar="delete" data-id="' + esc(x.id) + '">Delete</button></div>' : '') + '</article>'
  }

  function form() {
    if (!staff()) return ''
    if (!calendarTableReady) return '<div class="calendar-db-notice"><strong>Calendar event setup required</strong><span>Apply the academy calendar SQL migration in Supabase to enable creating, editing and deleting academy events. Existing training, fixture and tournament dates remain visible.</span></div>'
    const current = editingId ? events.find(x => x.id === editingId) : null
    const teams = (getTeams() || []).filter(x => x.is_active !== false)
    const opts = '<option value="">All academy teams</option>' + teams.map(t => '<option value="' + esc(t.name) + '" ' + (current?.ageGroup === t.name ? 'selected' : '') + '>' + esc(t.name) + '</option>').join('')
    return '<details class="calendar-form-panel" ' + (current ? 'open' : '') + '><summary>' + icon(current ? 'edit' : 'plus', 18) + ' ' + (current ? 'Edit academy event' : 'Add academy event') + '</summary>' +
      '<form id="calendar-event-form"><input type="hidden" name="id" value="' + esc(current?.sourceId || '') + '"><div class="calendar-form-grid">' +
      '<div class="calendar-form-wide"><label>Event title</label><input name="title" required maxlength="140" value="' + esc(current?.title || '') + '" placeholder="e.g. Academy Open Day"></div>' +
      '<div><label>Event type</label><select name="event_type"><option value="academy_event" ' + (!current || current.type === 'academy_event' ? 'selected' : '') + '>Academy event</option><option value="holiday" ' + (current?.type === 'holiday' ? 'selected' : '') + '>Holiday / closure</option><option value="deadline" ' + (current?.type === 'deadline' ? 'selected' : '') + '>Registration deadline</option></select></div>' +
      '<div><label>Team</label><select name="age_group">' + opts + '</select></div>' +
      '<div><label>Start date</label><input name="event_date" type="date" required value="' + esc(current?.startDate || key(cursor)) + '"></div>' +
      '<div><label>End date</label><input name="end_date" type="date" value="' + esc(current?.endDate !== current?.startDate ? current?.endDate || '' : '') + '"></div>' +
      '<div><label>Start time</label><input name="start_time" type="time" value="' + esc(current?.startTime || '') + '"></div>' +
      '<div><label>End time</label><input name="end_time" type="time" value="' + esc(current?.endTime || '') + '"></div>' +
      '<div class="calendar-form-wide"><label>Venue</label><input name="venue" maxlength="180" value="' + esc(current?.venue || '') + '" placeholder="Venue or location"></div>' +
      '<div class="calendar-form-wide"><label>Details</label><textarea name="description" rows="3" maxlength="2000">' + esc(current?.description || '') + '</textarea></div>' +
      '<label class="calendar-checkbox"><input type="checkbox" name="all_day" ' + (current?.allDay ? 'checked' : '') + '> All-day event</label>' +
      '<label class="calendar-checkbox"><input type="checkbox" name="is_published" ' + (current ? (current.published ? 'checked' : '') : 'checked') + '> Publish to parents</label></div>' +
      '<div class="calendar-form-actions"><button class="primary-btn" type="submit">' + (current ? 'Save changes' : 'Create event') + '</button>' +
      (current ? '<button class="secondary-btn" type="button" data-calendar="cancel">Cancel</button>' : '') + '</div>' +
      '<p class="calendar-form-note">Training, fixtures and tournament dates appear automatically. Use this form for academy events, holidays and deadlines.</p></form></details>'
  }

  function monthGrid() {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const start = addDays(first, -((first.getDay() + 6) % 7))
    const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
    const rows = days.map(d => {
      const list = shown().filter(x => occurs(x, d))
      const k = key(d)
      return '<button type="button" class="calendar-day ' + (d.getMonth() !== cursor.getMonth() ? 'is-outside ' : '') + (k === key(new Date()) ? 'is-today ' : '') + (selectedDate === k ? 'is-selected' : '') + '" data-calendar="date" data-date="' + k + '">' +
        '<span class="calendar-day-number">' + d.getDate() + '</span><span class="calendar-day-events">' +
        list.slice(0, 3).map(x => '<span class="calendar-day-event calendar-type-' + esc(x.type) + '">' + esc(x.title) + '</span>').join('') +
        (list.length > 3 ? '<span class="calendar-more-events">+' + (list.length - 3) + ' more</span>' : '') + '</span></button>'
    }).join('')
    const selected = selectedDate ? parse(selectedDate) : null
    const selectedEvents = selected ? shown().filter(x => occurs(x, selected)) : []
    return '<div class="calendar-month-grid">' + ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x => '<div class="calendar-weekday">' + x + '</div>').join('') + rows + '</div>' +
      (selected ? '<section class="calendar-selected-day"><h3>' + selected.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' }) + '</h3>' +
      (selectedEvents.map(pill).join('') || '<p class="calendar-empty-day">No events scheduled for this date.</p>') + '</section>' : '')
  }

  function weekGrid() {
    const monday = addDays(cursor, -((cursor.getDay() + 6) % 7))
    return '<div class="calendar-week-grid">' + Array.from({ length: 7 }, (_, i) => {
      const d = addDays(monday, i)
      const list = shown().filter(x => occurs(x, d))
      return '<section class="calendar-week-day"><h3>' + d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' }) + '</h3>' +
        (list.map(pill).join('') || '<span class="calendar-no-events">No events</span>') + '</section>'
    }).join('') + '</div>'
  }

  function listView() {
    const map = new Map()
    shown().forEach(x => { if (!map.has(x.startDate)) map.set(x.startDate, []); map.get(x.startDate).push(x) })
    return '<div class="calendar-list-view">' + [...map.entries()].map(([date, list]) =>
      '<section class="calendar-list-day"><h3>' + parse(date).toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }) + '</h3>' + list.map(pill).join('') + '</section>'
    ).join('') + (map.size ? '' : '<div class="empty-state">No calendar events found.</div>') + '</div>'
  }

  function renderPage() {
    const heading = view === 'month' ? cursor.toLocaleDateString('en-SG', { month: 'long', year: 'numeric' }) :
      view === 'week' ? 'Week of ' + addDays(cursor, -((cursor.getDay() + 6) % 7)).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' }) : 'All scheduled events'
    const teamOpts = [...new Set(events.map(x => String(x.ageGroup || '').split(', ')).flat().filter(Boolean))].sort()
    const content = view === 'month' ? monthGrid() : view === 'week' ? weekGrid() : listView()
    root.innerHTML = header() + '<main class="container academy-calendar-page">' + backButton() +
      '<div class="page-heading calendar-page-heading"><div><h2>Academy Calendar</h2><p class="muted">Training, matches, tournaments and important academy dates.</p></div><button class="secondary-btn" data-calendar="export">Export .ics</button></div>' +
      form() + '<section class="calendar-toolbar"><div class="calendar-date-navigation"><button class="secondary-btn" data-calendar="prev">‹</button><button class="secondary-btn" data-calendar="today">Today</button><button class="secondary-btn" data-calendar="next">›</button><strong>' + heading + '</strong></div>' +
      '<div class="calendar-toolbar-filters"><label>Team</label><select id="calendar-team-filter"><option value="all">All teams</option>' + teamOpts.map(x => '<option value="' + esc(x) + '" ' + (teamFilter === x ? 'selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' +
      '<div class="calendar-view-switch">' + ['month','week','list'].map(x => '<button data-calendar="view" data-view="' + x + '" class="' + (view === x ? 'active' : '') + '">' + x[0].toUpperCase() + x.slice(1) + '</button>').join('') + '</div></div></section>' +
      '<div class="calendar-legend">' + ['training','fixture','tournament','academy_event','holiday','deadline'].map(x => '<span><i class="calendar-legend-dot calendar-type-' + x + '"></i>' + label(x) + '</span>').join('') + '</div>' +
      content + '<section class="calendar-upcoming-summary"><h3>Upcoming at a glance</h3>' +
      (shown().filter(x => x.startDate >= key(new Date())).slice(0, 5).map(pill).join('') || '<p class="calendar-empty-day">No upcoming events.</p>') + '</section></main>'

    // Bind directly to the newly-rendered form so mobile/browser submission
    // cannot fall through to a normal page reload.
    const eventForm = root.querySelector('#calendar-event-form')
    if (eventForm) {
      eventForm.addEventListener('submit', async event => {
        event.preventDefault()
        event.stopPropagation()
        const button = eventForm.querySelector('[type="submit"]')
        if (button) { button.disabled = true; button.textContent = 'Saving…' }
        try {
          await save(eventForm)
        } catch (error) {
          console.error('Calendar save failed:', error)
          showMessage(error.message || 'Calendar event could not be saved.')
          if (button) {
            button.disabled = false
            button.textContent = editingId ? 'Save changes' : 'Create event'
          }
        }
      })
    }
  }

  async function renderCalendarPage() { await load(); renderPage() }

  function exportIcs() {
    const escape = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    const lines = shown().map(x => {
      const start = x.startDate.replace(/-/g, '')
      const endDate = x.endDate || x.startDate
      const end = endDate.replace(/-/g, '')
      const allDay = x.allDay || !x.startTime
      const startLine = allDay ? 'DTSTART;VALUE=DATE:' + start : 'DTSTART;TZID=Asia/Singapore:' + start + 'T' + x.startTime.replace(':', '') + '00'
      const endLine = allDay ? 'DTEND;VALUE=DATE:' + key(addDays(parse(endDate), 1)).replace(/-/g, '') :
        x.endTime ? 'DTEND;TZID=Asia/Singapore:' + end + 'T' + x.endTime.replace(':', '') + '00' :
        'DTEND;TZID=Asia/Singapore:' + start + 'T' + x.startTime.replace(':', '') + '00'
      return ['BEGIN:VEVENT','UID:' + escape(x.id) + '@gaulois-aerion','DTSTAMP:' + stamp,startLine,endLine,'SUMMARY:' + escape(x.title),x.venue ? 'LOCATION:' + escape(x.venue) : '',x.description ? 'DESCRIPTION:' + escape(x.description) : '','END:VEVENT'].filter(Boolean).join('\r\n')
    })
    const blob = new Blob([['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Gaulois Aerion Academy//Calendar//EN','CALSCALE:GREGORIAN',...lines,'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'gaulois-academy-calendar.ics'
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
  }

  async function save(formEl) {
    const values = new FormData(formEl)
    const id = String(values.get('id') || '')
    const start = String(values.get('event_date') || '')
    const end = String(values.get('end_date') || '') || null
    if (end && end < start) throw new Error('The end date cannot be earlier than the start date.')
    const data = {
      title: String(values.get('title') || '').trim(),
      event_type: values.get('event_type'),
      event_date: start,
      end_date: end,
      start_time: String(values.get('start_time') || '') || null,
      end_time: String(values.get('end_time') || '') || null,
      age_group: String(values.get('age_group') || '') || null,
      venue: String(values.get('venue') || '').trim() || null,
      description: String(values.get('description') || '').trim() || null,
      all_day: values.get('all_day') === 'on',
      is_published: values.get('is_published') === 'on'
    }
    if (!data.title || !start) throw new Error('Please enter an event title and start date.')
    const result = id
      ? await supabase.from('calendar_events').update(data).eq('id', id).select('id').single()
      : await supabase.from('calendar_events').insert({ ...data, created_by: getUser()?.id || null }).select('id').single()
    if (result.error) throw result.error
    if (!result.data?.id) throw new Error('The event could not be confirmed as saved.')
    editingId = null
    await renderCalendarPage()
    showMessage(id ? 'Calendar event updated.' : 'Calendar event created.')
  }

  async function deleteEvent(id) {
    const item = events.find(x => x.id === id)
    if (!item?.editable || !staff()) return
    if (!confirm('Delete "' + item.title + '" from the academy calendar?')) return
    const result = await supabase.from('calendar_events').delete().eq('id', item.sourceId).select('id')
    if (result.error) throw result.error
    if (!result.data?.length) throw new Error('The event was not deleted. Check staff permissions.')
    await renderCalendarPage()
    showMessage('Calendar event deleted.')
  }

  root.addEventListener('click', async event => {
    const target = event.target.closest('[data-calendar]')
    if (!target) return
    const action = target.dataset.calendar
    try {
      if (action === 'prev' || action === 'next' || action === 'today') {
        if (action === 'today') cursor = new Date()
        else if (view === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + (action === 'next' ? 1 : -1), 1)
        else cursor = addDays(cursor, action === 'next' ? 7 : -7)
        selectedDate = null; await renderCalendarPage()
      } else if (action === 'view') { view = target.dataset.view; renderPage() }
      else if (action === 'date') { selectedDate = target.dataset.date; renderPage() }
      else if (action === 'event') {
        const item = events.find(x => x.id === target.dataset.id)
        if (item) {
          root.querySelector('.calendar-floating-detail')?.remove()
          const panel = document.createElement('div')
          panel.className = 'calendar-floating-detail'
          panel.innerHTML = '<button type="button" class="calendar-detail-close">×</button>' + detail(item)
          root.querySelector('.academy-calendar-page')?.appendChild(panel)
        }
      } else if (action === 'edit') { editingId = target.dataset.id; await renderCalendarPage() }
      else if (action === 'delete') await deleteEvent(target.dataset.id)
      else if (action === 'cancel') { editingId = null; await renderCalendarPage() }
      else if (action === 'export') exportIcs()
    } catch (error) { console.error(error); showMessage(error.message || 'Calendar action failed.') }
  })
  root.addEventListener('click', event => {
    if (event.target.closest('.calendar-detail-close')) event.target.closest('.calendar-floating-detail')?.remove()
  })
  root.addEventListener('change', event => {
    if (event.target.id === 'calendar-team-filter') { teamFilter = event.target.value; renderPage() }
  })
  return { renderCalendarPage }
}
