const days = [
  {
    day: 'Tuesday',
    items: [
      ['5:00–6:30 PM', 'Boys U8, U9, U10 & U11', 'Girls — all age groups', 'Goalkeeper training'],
      ['6:30–8:00 PM', 'Boys U12, U13, U14, U15 & U17', 'Girls — all age groups', 'Goalkeeper training']
    ],
    note: 'Development pathway: EXECUTE'
  },
  {
    day: 'Wednesday',
    items: [
      ['4:00–5:00 PM', 'Player Masterclass', 'Goalkeeper Masterclass (maximum 5 players per group)', ''],
      ['5:00–6:30 PM', 'Girls Only — all age groups', 'Goalkeeper training', ''],
      ['6:30–8:00 PM', 'Boys U17 Game Preparation', 'Goalkeeper training', '']
    ]
  },
  {
    day: 'Thursday',
    items: [
      ['5:00–6:30 PM', 'Boys U8, U9, U10 & U11', 'Girls — all age groups', 'Goalkeeper training'],
      ['6:30–8:00 PM', 'Boys U12, U13, U14, U15 & U17', 'Girls — all age groups', 'Goalkeeper training']
    ],
    note: 'Development pathway: DECIDE'
  },
  {
    day: 'Friday',
    items: [
      ['5:00–6:30 PM', 'Boys U8, U9, U10 & U11', 'Girls — all age groups', 'Goalkeeper training'],
      ['6:30–8:00 PM', 'Boys U12, U13, U14 & U15', 'Girls — all age groups', 'Goalkeeper training']
    ],
    note: 'Development pathway: PREPARE'
  },
  {
    day: 'Saturday & Sunday',
    items: [
      ['10:00–11:00 AM', 'Ages 3–6', 'Weekend class', ''],
      ['10:00–11:00 AM', 'Ages 6–10', 'Weekend class', '']
    ],
    note: 'Recreational "Week-End" Program'
  }
];

export function renderTrainingSchedule({ collapsible = false, open = false } = {}) {
  const content = days.map(day => `
    <section class="ga-schedule-day">
      <div class="ga-schedule-day-heading">
        <h4>${day.day}</h4>
        ${day.note ? `<span>${day.note}</span>` : ''}
      </div>
      <div class="ga-schedule-items">
        ${day.items.map(([time, boys, girls, goalkeeper]) => `
          <article class="ga-schedule-item">
            <strong class="ga-schedule-time">${time}</strong>
            <div class="ga-schedule-details">
              <span>${boys}</span>
              <span>${girls}</span>
              ${goalkeeper ? `<small>${goalkeeper}</small>` : ''}
            </div>
          </article>
        `).join('')}
      </div>
    </section>
  `).join('');
  const body = `
    <div class="ga-training-schedule-intro">
      <span class="ga-schedule-kicker">GAULOIS AERION ACADEMY</span>
      <h3>Weekly Training Schedule</h3>
      <p>Training sessions for boys and girls across all age groups.</p>
    </div>
    <div class="ga-training-schedule-grid">${content}</div>
  `;
  if (collapsible) {
    return `<details class="ga-training-schedule-card" ${open ? 'open' : ''}>
      <summary><span><b>Weekly Training Schedule</b><small>View training days, times and age groups</small></span><span class="ga-schedule-toggle">＋</span></summary>
      ${body}
    </details>`;
  }
  return `<section class="ga-training-schedule-card">${body}</section>`;
}
