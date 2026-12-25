export const DEFAULT_TRAINING_SESSIONS = [
  { day: 'Tuesday', time: '5:00–6:30 PM', boys: 'Boys U8, U9, U10 & U11', girls: 'Girls — all age groups', goalkeeper: 'Goalkeeper training', note: 'Development pathway: EXECUTE' },
  { day: 'Tuesday', time: '6:30–8:00 PM', boys: 'Boys U12, U13, U14, U15 & U17', girls: 'Girls — all age groups', goalkeeper: 'Goalkeeper training', note: 'Development pathway: EXECUTE' },
  { day: 'Wednesday', time: '4:00–5:00 PM', boys: 'Player Masterclass', girls: 'Goalkeeper Masterclass (maximum 5 players per group)', goalkeeper: '', note: '' },
  { day: 'Wednesday', time: '5:00–6:30 PM', boys: 'Girls Only — all age groups', girls: 'Goalkeeper training', goalkeeper: '', note: '' },
  { day: 'Wednesday', time: '6:30–8:00 PM', boys: 'Boys U17 Game Preparation', girls: 'Goalkeeper training', goalkeeper: '', note: '' },
  { day: 'Thursday', time: '5:00–6:30 PM', boys: 'Boys U8, U9, U10 & U11', girls: 'Girls — all age groups', goalkeeper: 'Goalkeeper training', note: 'Development pathway: DECIDE' },
  { day: 'Thursday', time: '6:30–8:00 PM', boys: 'Boys U12, U13, U14, U15 & U17', girls: 'Girls — all age groups', goalkeeper: 'Goalkeeper training', note: 'Development pathway: DECIDE' },
  { day: 'Friday', time: '5:00–6:30 PM', boys: 'Boys U8, U9, U10 & U11', girls: 'Girls — all age groups', goalkeeper: 'Goalkeeper training', note: 'Development pathway: PREPARE' },
  { day: 'Friday', time: '6:30–8:00 PM', boys: 'Boys U12, U13, U14 & U15', girls: 'Girls — all age groups', goalkeeper: 'Goalkeeper training', note: 'Development pathway: PREPARE' },
  { day: 'Saturday & Sunday', time: '10:00–11:00 AM', boys: 'Ages 3–6', girls: 'Weekend class', goalkeeper: '', note: 'Recreational "Week-End" Program' },
  { day: 'Saturday & Sunday', time: '10:00–11:00 AM', boys: 'Ages 6–10', girls: 'Weekend class', goalkeeper: '', note: 'Recreational "Week-End" Program' }
];

const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderTrainingSchedule({ collapsible = false, open = false, schedule = DEFAULT_TRAINING_SESSIONS } = {}) {
  const rows = Array.isArray(schedule) ? schedule : DEFAULT_TRAINING_SESSIONS;
  const days = [...new Set(rows.map(row => row.day))];
  const content = days.map(day => {
    const items = rows.filter(row => row.day === day);
    const notes = [...new Set(items.map(row => row.note).filter(Boolean))];
    return `<section class="ga-schedule-day">
      <div class="ga-schedule-day-heading"><h4>${safe(day)}</h4>${notes.map(note => `<span>${safe(note)}</span>`).join('')}</div>
      <div class="ga-schedule-items">${items.map(row => `<article class="ga-schedule-item">
        <strong class="ga-schedule-time">${safe(row.time)}</strong>
        <div class="ga-schedule-details"><span>${safe(row.boys)}</span><span>${safe(row.girls)}</span>${row.goalkeeper ? `<small>${safe(row.goalkeeper)}</small>` : ''}</div>
      </article>`).join('')}</div>
    </section>`;
  }).join('');
  const body = `<div class="ga-training-schedule-intro"><span class="ga-schedule-kicker">GAULOIS AERION ACADEMY</span><h3>Weekly Training Schedule</h3><p>Training sessions for boys and girls across all age groups.</p></div><div class="ga-training-schedule-grid">${content}</div>`;
  if (collapsible) return `<details class="ga-training-schedule-card" ${open ? 'open' : ''}><summary><span><b>Weekly Training Schedule</b><small>View training days, times and age groups</small></span><span class="ga-schedule-toggle">＋</span></summary>${body}</details>`;
  return `<section class="ga-training-schedule-card">${body}</section>`;
}

export function renderTrainingScheduleEditor(schedule = DEFAULT_TRAINING_SESSIONS) {
  const rows = Array.isArray(schedule) ? schedule : DEFAULT_TRAINING_SESSIONS;
  return `<details class="ga-training-editor">
    <summary class="ga-training-editor-summary">
      <span class="ga-training-editor-heading"><span><strong>Edit Training Schedule</strong><small>Admin controls · Changes publish to parent and coach dashboards</small></span><span class="ga-training-editor-label">ADMIN ONLY</span></span>
      <span class="ga-training-editor-toggle" aria-hidden="true">＋</span>
    </summary>
    <form id="ga-training-editor-form"><div id="ga-training-editor-rows">${rows.map((row, i) => editorRow(row, i)).join('')}</div>
      <div class="ga-training-editor-actions"><button type="button" class="secondary-btn" data-action="training-add">＋ Add session</button><button type="submit" class="primary-btn">Save &amp; Publish Schedule</button></div>
    </form>
  </details>`;
}

function editorRow(row, i) {
  return `<article class="ga-training-edit-row">
    <div class="ga-training-edit-top"><strong>Session ${i + 1}</strong><button type="button" class="delete-btn" data-action="training-remove">Remove</button></div>
    <div class="ga-training-edit-grid">
      <label>Day<input name="day" value="${safe(row.day)}" required></label>
      <label>Time<input name="time" value="${safe(row.time)}" required></label>
      <label>Boys / age groups<input name="boys" value="${safe(row.boys)}"></label>
      <label>Girls / other group<input name="girls" value="${safe(row.girls)}"></label>
      <label>Goalkeeper / additional details<input name="goalkeeper" value="${safe(row.goalkeeper)}"></label>
      <label>Day note<input name="note" value="${safe(row.note)}"></label>
    </div>
  </article>`;
}

export function appendTrainingEditorRow(container, row = {day:'Monday',time:'5:00–6:00 PM',boys:'',girls:'',goalkeeper:'',note:''}) {
  const index = container.querySelectorAll('.ga-training-edit-row').length;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = editorRow(row, index);
  container.append(wrapper.firstElementChild);
}

export function readTrainingEditor(form) {
  return [...form.querySelectorAll('.ga-training-edit-row')].map(row => {
    const value = name => row.querySelector(`[name="${name}"]`)?.value.trim() || '';
    return { day:value('day'), time:value('time'), boys:value('boys'), girls:value('girls'), goalkeeper:value('goalkeeper'), note:value('note') };
  }).filter(row => row.day && row.time);
}
