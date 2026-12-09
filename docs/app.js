import { readTracker } from './feed.js?v=refresh-progress';

const REFRESH_MS = 5000;
const RETRY_MS = 15000;
const LOAD_RETRY_MS = 1000;
const PAGE_SIZE = 12;
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LEAVE_COLORS = ['#12a375', '#2ab87d', '#70c9a0', '#087f80', '#16abc0', '#2687d4', '#185fa8', '#194477'];
const PAGE = {
  overview: ['Overview', 'Leave overview', 'Track leave and absences across CDD sections.'],
  log: ['Leave log', 'Leave log', 'See the individual calendar marks recorded in the tracker.'],
  employees: ['Employees', 'Employees', 'Review the marks recorded for each employee in the selected year.'],
  issues: ['Sheet issues', 'Sheet issues', 'Review dates, colors and amounts the dashboard could not interpret.'],
};
const ICON = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2m-8 3h2"/>',
  overview: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  list: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8m-8 4h8m-8 4h6"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-15a3 3 0 0 1 0 6m4 9v-2a4 4 0 0 0-3-3.9"/>',
  warning: '<path d="M10.3 4.6 3 17a2 2 0 0 0 1.8 3h14.4a2 2 0 0 0 1.8-3L13.7 4.6a2 2 0 0 0-3.4 0ZM12 9v4m0 3h.01"/>',
  sheet: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10Zm0 0v7h7M8 13h8m-8 4h8m-4-4v4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-1.8 6m2-12v6h-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  arrow: '<path d="M4 12h15m-6-5 5 5-5 5"/>',
  previous: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  chart: '<path d="M4 4v15a1 1 0 0 0 1 1h15M8 16v-4m4 4V7m4 9v-6m4 6V5"/>',
  pie: '<path d="M12 3v9h9a9 9 0 1 1-9-9Zm4 0v5h5a7 7 0 0 0-5-5Z"/>',
};

const $ = id => document.getElementById(id);
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => escapes[char]);
const safeColor = value => /^#[\da-f]{6}$/i.test(value) ? value : '#287c9e';
const plural = (count, singular) => `${count} ${count === 1 ? singular : singular === 'entry' ? 'entries' : singular + 's'}`;
const isAbsence = record => record.type.toLowerCase() === 'absent';
const format = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 });
const dates = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const fullDate = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', dateStyle: 'full' });
const monthName = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const time = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const state = {
  data: null, year: null, section: '',
  view: 'overview', search: '', type: '', page: 0,
  calendarMonth: null, calendarDate: '',
  timer: 0, progressTimer: 0, loading: false, error: '', failures: 0,
};

function populate(element, options, selected) {
  element.replaceChildren(...options.map(([value, label]) => new Option(label, value, false, String(value) === String(selected))));
}

function selectedYear() {
  const years = [...state.data.years].sort((a, b) => b.year - a.year);
  const preferred = years.find(item => item.year === Number(today.format(new Date()).slice(0, 4))) || years[0];
  const year = years.find(item => item.year === state.year) || preferred;
  if (year.year !== state.year) state.calendarMonth = null;
  state.year = year.year;
  populate($('year'), years.map(item => [item.year, item.year]), state.year);
  const sections = [...new Set(year.employees.map(person => person.section))].sort();
  if (!sections.includes(state.section)) state.section = '';
  populate($('section'), [['', 'All sections'], ...sections.map(section => [section, section])], state.section);
  return year;
}

function selectView() {
  const requested = location.hash.slice(1);
  state.view = Object.hasOwn(PAGE, requested) ? requested : 'overview';
  if (state.view !== 'overview' && $('date-dialog').open) $('date-dialog').close();
  state.search = '';
  state.type = '';
  state.page = 0;
  render();
}

function renderSyncStatus() {
  const status = $('sync-status');
  const label = state.error ? 'Live update delayed' : state.data ? 'Google Sheets live' : 'Google Sheets';
  const lastRead = state.data ? `Last read ${time.format(new Date(state.data.syncedAt))}` : '';
  status.dataset.status = state.error ? 'stale' : state.data ? 'live' : 'loading';
  if (status.lastElementChild.textContent !== label) status.lastElementChild.textContent = label;
  status.title = lastRead ? `${lastRead} (Manila)` : '';
  $('side-status').textContent = lastRead || (state.error ? label : 'Awaiting first read');
  $('refresh').disabled = state.loading;
  $('retry-load').disabled = state.loading;
  $('load-error').hidden = Boolean(state.data || !state.error);
  $('connection-message').hidden = !state.data || !state.error;
  $('connection-message').textContent = state.error;
}

function render() {
  const [breadcrumb, title, description] = PAGE[state.view];
  $('breadcrumb').textContent = breadcrumb;
  $('page-title').textContent = title;
  $('page-description').textContent = description;
  document.querySelectorAll('[data-view]').forEach(link => {
    if (link.dataset.view === state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  $('period-filters').hidden = !state.data;
  if (!state.data) {
    renderSyncStatus();
    return;
  }
  const year = selectedYear();
  $('issue-badge').textContent = year.issues.length;
  $('issue-badge').hidden = !year.issues.length;

  const employees = year.employees.filter(person => !state.section || person.section === state.section);
  const byId = new Map(employees.map(person => [person.id, person]));
  const colors = new Map(year.types.map(({ label }, index) => [label, LEAVE_COLORS[index % LEAVE_COLORS.length]]));
  const records = year.entries.filter(entry => byId.has(entry.employeeId)).map(entry =>
    ({ ...entry, color: colors.get(entry.type) || '#287c9e', employee: byId.get(entry.employeeId) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const active = document.activeElement;
  const restore = $('view').contains(active) && active.id;
  const selection = restore && active.tagName === 'INPUT' ? [active.selectionStart, active.selectionEnd] : null;
  $('view').innerHTML = ({
    overview: () => overview(year, employees, records),
    log: () => log(year, records),
    employees: () => employeePage(employees, records),
    issues: () => issuesPage(year),
  })[state.view]();
  if (restore && $(restore)) {
    $(restore).focus({ preventScroll: true });
    if (selection) $(restore).setSelectionRange(...selection);
  }
  if (state.calendarDate) renderDateDialog(year, records);
  renderSyncStatus();
}

function metric(label, amount, detail, symbol, tone) {
  return `<article class="card metric metric--${tone}">
    <div class="metric-head"><h2>${label}</h2><span class="metric-icon">${icon(symbol)}</span></div>
    <p class="metric-value">${format.format(amount)}</p>
    <p class="metric-detail">${detail}</p>
  </article>`;
}

function chartHeading(id, title, detail, symbol) {
  return `<header class="chart-heading">
    <div><h2 class="card-title" id="${id}">${title}</h2><p class="card-detail">${detail}</p></div>
    <span class="chart-icon">${icon(symbol)}</span>
  </header>`;
}

function overview(year, employees, records) {
  const hours = records.reduce((sum, record) => sum + (record.hours || 0), 0);
  const leave = records.filter(record => !isAbsence(record));
  const markedEmployees = new Set(records.map(record => record.employeeId)).size;
  return `<div class="metrics">
    ${metric('Calendar marks', records.length, 'Leave and absence entries', 'calendar', 'green')}
    ${metric('Full-day leave', leave.filter(record => record.hours === null).length, `${format.format(hours)} partial hours across all marks`, 'check', 'teal')}
    ${metric('Absence marks', records.length - leave.length, 'Cells marked Absent', 'clock', 'cyan')}
    ${metric('Employees tracked', employees.length, `${plural(markedEmployees, 'employee')} with a mark`, 'users', 'blue')}
  </div>
  <div class="charts">
    <section class="card chart-card activity-card" aria-labelledby="monthly-activity-title">
      ${chartHeading('monthly-activity-title', 'Monthly activity', `Calendar marks per month in ${year.year}`, 'chart')}
      ${monthlyChart(records, year.dates)}
    </section>
    <section class="card chart-card types-card" aria-labelledby="leave-types-title">
      ${chartHeading('leave-types-title', 'Leave and absence types', 'Calendar marks by category', 'pie')}
      ${typeChart(records)}
    </section>
    <section class="card chart-card calendar-card" aria-labelledby="leave-calendar-title">
      ${chartHeading('leave-calendar-title', 'Leave calendar', 'Select a date to see who’s on leave.', 'calendar')}
      ${leaveCalendar(year, leave)}
    </section>
  </div>
  <section class="card recent-card">
    <div class="table-head"><div><h2 class="card-title">Latest calendar entries</h2>
    <p class="card-detail">By leave date</p></div><a class="button table-action" href="#log">View leave log ${icon('arrow')}</a></div>
    ${entryTable(records.slice(0, 5))}
  </section>`;
}

function leaveCalendar(year, leave) {
  const currentDate = today.format(new Date());
  const currentYear = Number(currentDate.slice(0, 4));
  const currentMonth = Number(currentDate.slice(5, 7));
  state.calendarMonth ??= year.year === currentYear ? currentMonth : (year.dates[0]?.month || 1);
  const month = state.calendarMonth;
  const offset = new Date(Date.UTC(year.year, month - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year.year, month, 0)).getUTCDate();
  const coverage = new Map(year.dates.map(day => [day.date, day]));
  const counts = new Map();
  for (const entry of leave) counts.set(entry.date, (counts.get(entry.date) || 0) + 1);

  const options = MONTH_LABELS.map((_, index) => {
    const value = index + 1;
    return `<option value="${value}" ${value === month ? 'selected' : ''}>
      ${monthName.format(new Date(Date.UTC(year.year, index, 1)))}
    </option>`;
  }).join('');
  const weekdays = WEEKDAYS.map(day => `<abbr title="${day}">${day.slice(0, 3)}</abbr>`).join('');
  const days = Array.from({ length }, (_, index) => {
    const day = index + 1;
    const date = new Date(Date.UTC(year.year, month - 1, day));
    const iso = date.toISOString().slice(0, 10);
    const trackerDay = coverage.get(iso);
    const count = counts.get(iso) || 0;
    const status = count ? plural(count, 'leave record') : trackerDay?.holiday ? 'Holiday' : trackerDay ? 'No leave recorded' : 'No calendar data';
    const label = `${fullDate.format(date)} — ${status}`;
    return `<button class="calendar-day" type="button" id="day-${iso}" data-date="${iso}"
      data-availability="${count ? 'leave' : trackerDay?.holiday ? 'holiday' : trackerDay ? 'empty' : 'untracked'}"
      aria-label="${escape(label)}" title="${escape(label)}" aria-haspopup="dialog"
      ${iso === currentDate ? 'aria-current="date"' : ''}>${day}</button>`;
  }).join('');

  return `<div class="calendar-controls">
    <button class="button icon-button" type="button" id="calendar-prev" data-calendar-step="-1"
      aria-label="Previous month" ${month === 1 ? 'disabled' : ''}>${icon('previous')}</button>
    <select id="calendar-month" aria-label="Calendar month">${options}</select>
    <button class="button icon-button" type="button" id="calendar-next" data-calendar-step="1"
      aria-label="Next month" ${month === 12 ? 'disabled' : ''}>${icon('next')}</button>
  </div>
  <div class="calendar-grid">
    ${weekdays}
    ${'<span aria-hidden="true"></span>'.repeat(offset)}${days}
  </div>
  <p class="calendar-key"><i class="dot" aria-hidden="true"></i> Leave recorded</p>`;
}

function renderDateDialog(year, records) {
  const iso = state.calendarDate;
  const trackerDay = year.dates.find(day => day.date === iso);
  const leave = records.filter(record => record.date === iso && !isAbsence(record))
    .sort((a, b) => a.employee.name.localeCompare(b.employee.name));
  const emptyMessage = !trackerDay ? 'The tracker has no verified calendar data for this date.'
    : trackerDay.holiday ? 'This date is marked as a holiday in the tracker.'
    : state.section ? `No leave recorded in ${state.section} on this date.` : 'No leave recorded on this date.';
  $('date-dialog-date').textContent = fullDate.format(new Date(iso));
  $('date-dialog-content').innerHTML = table(['Employee', 'Section', 'Leave type'], leave.map(record => [
    employeeCell(record.employee), escape(record.employee.section), leaveTypeBadge(record),
  ]), emptyMessage);
}

function monthlyChart(records, calendar) {
  const counts = Array(12).fill(0);
  const covered = new Set(calendar.map(day => day.month));
  records.forEach(record => counts[Number(record.date.slice(5, 7)) - 1]++);
  const peak = Math.max(...counts);
  const roughTick = Math.max(1, peak / 4);
  const magnitude = 10 ** Math.floor(Math.log10(roughTick));
  const tick = [1, 2, 2.5, 5, 10].map(step => step * magnitude)
    .find(step => Number.isInteger(step) && step >= roughTick);
  return `<div class="plot">
    <div class="axis" aria-hidden="true">${[4, 3, 2, 1, 0].map(i => `<span>${i * tick}</span>`).join('')}</div>
    <div class="bars"><div class="gridlines" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
    ${counts.map((count, index) => {
      const hasData = covered.has(index + 1);
      const label = hasData ? `${MONTH_LABELS[index]}, ${plural(count, 'mark')}` : `${MONTH_LABELS[index]}, no calendar data`;
      return `<div class="bar-group" id="activity-month-${index + 1}" tabindex="0" role="img"
        aria-label="${label}" data-covered="${hasData}">
        <div class="bar-track" aria-hidden="true">
          ${count ? `<div class="bar-fill" data-peak="${count === peak}" style="height:${count / (4 * tick) * 100}%">
            <span class="bar-value">${format.format(count)}</span>
          </div>` : '<span class="bar-baseline"></span>'}
        </div>
        <span class="bar-label" aria-hidden="true">${MONTH_LABELS[index]}</span>
        <span class="bar-tooltip" aria-hidden="true">${label}</span>
      </div>`;
    }).join('')}</div></div>`;
}

function typeChart(records) {
  const counts = new Map();
  records.forEach(({ type, color }) => {
    if (!counts.has(type)) counts.set(type, { type, color: safeColor(color), count: 0 });
    counts.get(type).count++;
  });
  const items = [...counts.values()].sort((a, b) => b.count - a.count);
  let cursor = 0;
  const bands = items.map(({ color, count }) => {
    const start = cursor;
    cursor += count / records.length * 100;
    return `${color} ${start}% ${cursor}%`;
  });
  const paint = items.length ? `conic-gradient(from -90deg, ${bands.join(',')})` : '#e5eef2';
  return `<div class="breakdown"><div class="donut-stage"><div class="donut" style="background:${paint}">
    <div class="donut-inner"><strong>${format.format(records.length)}</strong><small>Total marks</small></div>
    </div></div>
    ${items.length ? `<ul class="legend">${items.map(({ type, color, count }) =>
      `<li class="legend-line"><i class="dot" aria-hidden="true" style="--dot:${color}"></i><span>${escape(type)}</span><strong>${format.format(count)}</strong></li>`
    ).join('')}</ul>` : '<p class="card-detail">No marked dates for this selection.</p>'}
    </div>`;
}

function employeeCell(person) {
  const words = person.name.match(/[\p{L}\p{N}]+/gu) || [];
  const initials = words.slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const shade = person.name.codePointAt(0) % 3;
  return `<div class="employee"><span class="avatar" data-shade="${shade}" aria-hidden="true">${escape(initials)}</span>${escape(person.name)}</div>`;
}

function table(headers, rows, message) {
  if (!rows.length) return `<p class="empty">${escape(message)}</p>`;
  return `<div class="table-scroll" tabindex="0" aria-label="Scrollable table"><table><thead><tr>
    ${headers.map(header => `<th scope="col">${header}</th>`).join('')}
    </tr></thead><tbody>${rows.map(row => '<tr>' + row.map(cell => `<td>${cell}</td>`).join('') + '</tr>').join('')}</tbody></table></div>`;
}

function leaveTypeBadge(record) {
  return `<span class="badge"><i class="dot" style="--dot:${safeColor(record.color)}"></i>${escape(record.type)}</span>`;
}

function entryTable(records) {
  return table(['Employee', 'Section', 'Leave type', 'Date', 'Amount', 'Sheet cell'], records.map(record => [
    employeeCell(record.employee), escape(record.employee.section),
    leaveTypeBadge(record),
    dates.format(new Date(record.date)),
    record.hours === null ? '1 day' : `${format.format(record.hours)} ${record.hours === 1 ? 'hour' : 'hours'}`,
    escape(record.cell),
  ]), 'No calendar marks for this selection.');
}

function searchBox(placeholder) {
  return `<label>${icon('search')}<span class="sr-only">${placeholder}</span>
    <input id="search" type="search" value="${escape(state.search)}" placeholder="${placeholder}"></label>`;
}

function showPage(items, singular, draw) {
  state.page = Math.min(state.page, Math.max(0, Math.ceil(items.length / PAGE_SIZE) - 1));
  const offset = state.page * PAGE_SIZE;
  const page = items.slice(offset, offset + PAGE_SIZE);
  return draw(page) + (items.length ? `<div class="table-footer">
    <span>${offset + 1}–${offset + page.length} of ${plural(items.length, singular)}</span>
    <div class="pager"><button type="button" class="button" data-page="-1" ${state.page === 0 ? 'disabled' : ''}>Previous</button>
    <button type="button" class="button" data-page="1" ${offset + page.length === items.length ? 'disabled' : ''}>Next</button></div>
    </div>` : '');
}

function log(year, records) {
  const query = state.search.trim().toLowerCase();
  const matches = records.filter(record => (!state.type || record.type === state.type) &&
    [record.employee.name, record.employee.section, record.date, record.cell].join(' ').toLowerCase().includes(query));
  const options = ['', ...year.types.map(type => type.label)].map(label =>
    `<option value="${escape(label)}" ${state.type === label ? 'selected' : ''}>${escape(label || 'All leave types')}</option>`);
  return `<section class="card">
    <div class="table-head"><h2 class="card-title">Calendar entries</h2><div class="list-filters">
    ${searchBox('Search entries')}<label><span class="sr-only">Leave type</span><select id="type">${options.join('')}</select></label></div></div>
    ${showPage(matches, 'entry', entryTable)}
  </section>`;
}

function employeePage(employees, records) {
  const marks = new Map();
  records.forEach(record => {
    if (!marks.has(record.employeeId)) marks.set(record.employeeId, { days: 0, hours: 0, total: 0 });
    const count = marks.get(record.employeeId);
    count.total++;
    if (record.hours === null) count.days++;
    else count.hours += record.hours;
  });
  const query = state.search.trim().toLowerCase();
  const matches = employees.filter(person => `${person.name} ${person.section}`.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name));
  return `<section class="card">
    <div class="table-head"><h2 class="card-title">Employee roster</h2><div class="list-filters">${searchBox('Search employees')}</div></div>
    ${showPage(matches, 'employee', page => table(['Employee', 'Section', 'Total marks', 'Full-day marks', 'Partial hours'], page.map(person => {
      const { total = 0, days = 0, hours = 0 } = marks.get(person.id) || {};
      return [employeeCell(person), escape(person.section), total, days, format.format(hours)];
    }), 'No employees match this selection.'))}
  </section>`;
}

function issuesPage(year) {
  return `<section class="card"><div class="table-head"><div><h2 class="card-title">Review calendar cells</h2>
    <p class="card-detail">Issues apply to the whole year tab. A marked cell with an unclear date, type or amount is excluded from totals.</p></div></div>
    ${showPage(year.issues, 'issue', page => table(['Sheet cell', 'Issue'], page.map(issue =>
      [escape(issue.cell), escape(issue.message)]), 'No issues found for this year.'))}
    </section>`;
}

function schedule() {
  clearTimeout(state.timer);
  if (document.hidden) return;
  const delay = state.failures ? Math.min(60000, RETRY_MS * 2 ** (state.failures - 1)) : REFRESH_MS;
  state.timer = setTimeout(sync, delay);
}

function updateRefreshProgress(percent, stage) {
  const ring = $('refresh-ring');
  ring.style.setProperty('--refresh-complete', `${percent}%`);
  ring.setAttribute('aria-valuenow', percent);
  $('refresh-percentage').textContent = `${percent}%`;
  $('refresh-stage').textContent = stage;
}

async function loadSnapshot(showProgress) {
  const onResponse = showProgress ? () => updateRefreshProgress(50, 'Reading the response…') : undefined;
  const request = readTracker(AbortSignal.timeout(20000), onResponse);
  if (!showProgress || state.data) return request;

  const startupDeadline = AbortSignal.timeout(32000);
  try {
    return await request;
  } catch {
    updateRefreshProgress(25, 'Trying Google Sheets again…');
    await new Promise(resolve => setTimeout(resolve, LOAD_RETRY_MS));
    return readTracker(startupDeadline, onResponse);
  }
}

async function sync({ showProgress = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  const progress = $('refresh-progress');
  if (showProgress) {
    clearTimeout(state.progressTimer);
    updateRefreshProgress(25, 'Fetching leave data…');
    progress.hidden = false;
  }
  renderSyncStatus();
  try {
    const snapshot = await loadSnapshot(showProgress);
    if (showProgress) updateRefreshProgress(75, 'Updating the dashboard…');
    const changed = !state.data || JSON.stringify(snapshot.years) !== JSON.stringify(state.data.years);
    state.data = snapshot;
    state.failures = 0;
    state.error = '';
    if (changed) render();
    if (showProgress) {
      updateRefreshProgress(100, 'Dashboard updated');
      state.progressTimer = setTimeout(() => { progress.hidden = true; }, 460);
    }
  } catch (err) {
    if (showProgress) progress.hidden = true;
    state.failures++;
    state.error = err.name === 'TypeError' || err.name === 'TimeoutError'
      ? 'Could not reach the leave feed.' : err.message;
    if (state.data) state.error += ' Showing the last successful read while the dashboard retries.';
  } finally {
    state.loading = false;
    renderSyncStatus();
    schedule();
  }
}

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
$('close-date-dialog').addEventListener('click', () => $('date-dialog').close());
$('date-dialog').addEventListener('close', () => {
  const trigger = $(`day-${state.calendarDate}`);
  state.calendarDate = '';
  $('date-dialog-content').replaceChildren();
  trigger?.focus({ preventScroll: true });
});
function refreshDashboard() {
  clearTimeout(state.timer);
  sync({ showProgress: true });
}

$('refresh').addEventListener('click', refreshDashboard);
$('retry-load').addEventListener('click', refreshDashboard);
$('year').addEventListener('change', event => {
  state.year = Number(event.target.value);
  state.calendarMonth = null;
  state.type = '';
  state.page = 0;
  render();
});
$('section').addEventListener('change', event => {
  state.section = event.target.value;
  state.page = 0;
  render();
});
$('view').addEventListener('input', event => {
  if (event.target.id !== 'search') return;
  state.search = event.target.value;
  state.page = 0;
  render();
});
$('view').addEventListener('change', event => {
  if (event.target.id === 'calendar-month') {
    state.calendarMonth = Number(event.target.value);
    render();
    return;
  }
  if (event.target.id !== 'type') return;
  state.type = event.target.value;
  state.page = 0;
  render();
});
$('view').addEventListener('click', event => {
  const day = event.target.closest('[data-date]');
  if (day) {
    state.calendarDate = day.dataset.date;
    render();
    $('date-dialog').showModal();
    return;
  }
  const month = event.target.closest('[data-calendar-step]');
  if (month) {
    state.calendarMonth += Number(month.dataset.calendarStep);
    render();
    if ($(month.id).disabled) $('calendar-month').focus();
    return;
  }
  const page = event.target.closest('[data-page]');
  if (!page) return;
  state.page += Number(page.dataset.page);
  render();
});
document.addEventListener('visibilitychange', () => {
  clearTimeout(state.timer);
  if (!document.hidden) sync();
});
window.addEventListener('hashchange', selectView);
selectView();
sync({ showProgress: true });
