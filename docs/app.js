import { preview } from './demo.js';
import { readTracker, trackerId } from './sheet.js';

const REFRESH_MS = 15000;
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const PAGE_SIZE = 12;
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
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
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 4 1-1h2l1 1 .5 2 1.7 1 2-.6 1.7 1.7-.6 2 1 1.7 2 .5v2.4l-2 .5-1 1.7.6 2-1.7 1.7-2-.6-1.7 1-.5 2h-2.4l-.5-2-1.7-1-2 .6L4.5 19l.6-2-1-1.7-2-.5v-2.4l2-.5 1-1.7-.6-2 1.7-1.7 2 .6 1.7-1z" transform="translate(1 0) scale(.9)"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-1.8 6m2-12v6h-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  arrow: '<path d="M4 12h15m-6-5 5 5-5 5"/>',
  previous: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
};

const $ = id => document.getElementById(id);
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => escapes[char]);
const safeColor = value => /^#[\da-f]{6}$/i.test(value) ? value : '#8683ef';
const plural = (count, singular) => `${count} ${count === 1 ? singular : singular === 'entry' ? 'entries' : singular + 's'}`;
const isAbsence = record => record.type.toLowerCase() === 'absent';
const format = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 });
const dates = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const fullDate = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', dateStyle: 'full' });
const monthName = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const time = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const state = {
  data: preview, isDemo: true, year: preview.years[0].year, section: '',
  view: 'overview', search: '', type: '', page: 0, token: '', sheet: '',
  calendarMonth: null, calendarDate: '',
  deadline: 0, timer: 0, controller: null, loading: false, error: '', failures: 0,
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

function renderConnection() {
  const status = $('sync-status');
  status.dataset.status = state.isDemo ? 'demo' : state.error ? 'stale' : 'live';
  status.lastElementChild.textContent = state.loading && state.isDemo ? 'Connecting…' :
    state.isDemo ? 'Demo data' : state.error ? 'Sync paused' : 'Google Sheets live';
  status.title = !state.isDemo && state.data.syncedAt ? `Last read ${time.format(new Date(state.data.syncedAt))} (Manila)` : '';
  $('side-status').textContent = state.isDemo ? 'Demo data' : `Last read ${time.format(new Date(state.data.syncedAt))}`;
  $('refresh').hidden = state.isDemo || !state.token;
  $('refresh').disabled = state.loading;
  $('connect').lastElementChild.textContent = state.isDemo ? 'Connect Google Sheets' : 'Sheet connection';
  $('connection-message').hidden = !state.error;
  $('connection-message').textContent = state.error;
}

function render() {
  const year = selectedYear();
  const [breadcrumb, title, description] = PAGE[state.view];
  $('breadcrumb').textContent = breadcrumb;
  $('page-title').textContent = title;
  $('page-description').textContent = description;
  $('issue-badge').textContent = year.issues.length;
  $('issue-badge').hidden = !year.issues.length;
  document.querySelectorAll('[data-view]').forEach(link => {
    if (link.dataset.view === state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const employees = year.employees.filter(person => !state.section || person.section === state.section);
  const byId = new Map(employees.map(person => [person.id, person]));
  const records = year.entries.filter(entry => byId.has(entry.employeeId)).map(entry =>
    ({ ...entry, employee: byId.get(entry.employeeId) })).sort((a, b) => b.date.localeCompare(a.date));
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
  renderConnection();
}

function metric(label, amount, detail, symbol, tone = '') {
  return `<article class="card metric">
    <div class="metric-head"><span class="metric-icon ${tone}">${icon(symbol)}</span>${label}</div>
    <p class="metric-value">${format.format(amount)}</p><p class="metric-detail">${detail}</p>
  </article>`;
}

function overview(year, employees, records) {
  const hours = records.reduce((sum, record) => sum + (record.hours || 0), 0);
  const leave = records.filter(record => !isAbsence(record));
  const markedEmployees = new Set(records.map(record => record.employeeId)).size;
  return `<div class="metrics">
    ${metric('Calendar marks', records.length, 'Leave and absence entries', 'calendar')}
    ${metric('Full-day leave', leave.filter(record => record.hours === null).length, `${format.format(hours)} partial hours across all marks`, 'check', 'green')}
    ${metric('Absence marks', records.length - leave.length, 'Cells marked Absent', 'clock', 'amber')}
    ${metric('Employees tracked', employees.length, `${plural(markedEmployees, 'employee')} with a mark`, 'users', 'blue')}
  </div>
  <div class="charts">
    <section class="card chart-card"><h2 class="card-title">Monthly activity</h2>
    <p class="card-detail">Calendar marks per month in ${year.year}</p>${monthlyChart(records, year.dates)}</section>
    <section class="card chart-card"><h2 class="card-title">Leave and absence types</h2>
    <p class="card-detail">Calendar marks by category</p>${typeChart(records)}</section>
    <section class="card chart-card calendar-card" aria-labelledby="leave-calendar-title">
      <h2 class="card-title" id="leave-calendar-title">Leave calendar</h2>
      <p class="card-detail">Select a date to see who’s on leave.</p>
      ${leaveCalendar(year, leave)}
    </section>
  </div>
  <section class="card">
    <div class="table-head"><div><h2 class="card-title">Latest calendar entries</h2>
    <p class="card-detail">By leave date</p></div><a class="button" href="#log">View leave log ${icon('arrow')}</a></div>
    ${entryTable(records.slice(0, 5), year.sheetId)}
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
  const tick = Math.max(1, Math.ceil(peak / 4));
  return `<div class="plot">
    <div class="axis" aria-hidden="true">${[4, 3, 2, 1, 0].map(i => `<span>${i * tick}</span>`).join('')}</div>
    <div class="bars"><div class="gridlines" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
    ${counts.map((count, index) => {
      const label = covered.has(index + 1) ? `${MONTH_LABELS[index]}: ${plural(count, 'mark')}` : `${MONTH_LABELS[index]}: no calendar data`;
      return `<div class="bar-group" tabindex="0" title="${label}" aria-label="${label}">
        <div class="bar-track"><span class="bar-fill ${count === peak && count ? 'peak' : ''}" style="height:${count / (4 * tick) * 100}%"></span></div>
        <span>${MONTH_LABELS[index]}</span></div>`;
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
  const paint = items.length ? `conic-gradient(${bands.join(',')})` : '#e8eaf4';
  return `<div class="breakdown"><div class="donut" style="background:${paint}" aria-hidden="true">
    <div class="donut-inner"><strong>${records.length}</strong><small>marks</small></div>
    </div><div class="legend">${items.length ? items.map(({ type, color, count }) =>
      `<div class="legend-line"><i class="dot" style="--dot:${color}"></i><span>${escape(type)}</span><strong>${count}</strong></div>`
    ).join('') : '<p>No marked dates for this selection.</p>'}</div></div>`;
}

function employeeCell(person) {
  const words = person.name.match(/[\p{L}\p{N}]+/gu) || [];
  const initials = words.slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const shade = person.name.codePointAt(0) % 3;
  return `<div class="employee"><span class="avatar" data-shade="${shade}" aria-hidden="true">${escape(initials)}</span>${escape(person.name)}</div>`;
}

function cellLink(sheetId, cell) {
  if (state.isDemo || !Number.isInteger(sheetId) || !/^[A-Z]+\d+$/.test(cell)) return escape(cell);
  return `<a class="sheet-link" href="${escape(state.data.url)}#gid=${sheetId}&amp;range=${cell}" target="_blank" rel="noopener">${cell}</a>`;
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

function entryTable(records, sheetId) {
  return table(['Employee', 'Section', 'Leave type', 'Date', 'Amount', 'Sheet cell'], records.map(record => [
    employeeCell(record.employee), escape(record.employee.section),
    leaveTypeBadge(record),
    dates.format(new Date(record.date)),
    record.hours === null ? '1 day' : `${format.format(record.hours)} ${record.hours === 1 ? 'hour' : 'hours'}`,
    cellLink(sheetId, record.cell),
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
    ${showPage(matches, 'entry', page => entryTable(page, year.sheetId))}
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
      [cellLink(year.sheetId, issue.cell), escape(issue.message)]), 'No issues found for this year.'))}
    </section>`;
}

function schedule() {
  clearTimeout(state.timer);
  if (document.hidden || !state.token) return;
  const delay = state.failures ? Math.min(60000, REFRESH_MS * 2 ** (state.failures - 1)) : REFRESH_MS;
  state.timer = setTimeout(sync, delay);
}

async function sync() {
  if (!state.token || state.loading) return;
  if (Date.now() >= state.deadline) {
    state.token = '';
    state.error = 'Google access expired. Reconnect to continue live updates.';
    renderConnection();
    return;
  }
  const controller = new AbortController();
  state.controller = controller;
  state.loading = true;
  renderConnection();
  try {
    const snapshot = await readTracker(state.sheet, state.token, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
    if (controller.signal.aborted) return;
    if (!snapshot.years.length) throw new Error('No calendar data was returned by Google.');
    const nextYears = JSON.stringify(snapshot.years);
    const changed = state.isDemo || nextYears !== JSON.stringify(state.data.years);
    if (state.isDemo) {
      state.year = Number(today.format(new Date()).slice(0, 4));
      state.calendarMonth = null;
      state.page = 0;
    }
    state.data = snapshot;
    state.isDemo = false;
    state.failures = 0;
    state.error = '';
    if (changed) render();
  } catch (err) {
    if (controller.signal.aborted) return;
    state.failures++;
    if ([401, 403, 404].includes(err.status)) state.token = '';
    const offline = err.name === 'TypeError' || err.name === 'TimeoutError';
    state.error = offline ? 'Could not reach Google Sheets. The dashboard will retry automatically.' : err.message;
    if (!state.isDemo) state.error += ' Showing the last successful read.';
  } finally {
    if (state.controller === controller) {
      state.controller = null;
      state.loading = false;
      renderConnection();
      schedule();
    }
  }
}

function resetConnection() {
  state.controller?.abort();
  clearTimeout(state.timer);
  Object.assign(state, {
    data: preview, isDemo: true, year: preview.years[0].year, section: '', page: 0,
    calendarMonth: null,
    sheet: '', token: '', error: '', failures: 0, controller: null, loading: false,
  });
  render();
}

function authError(message) {
  $('auth-error').textContent = message;
  $('auth-error').hidden = false;
}

function connect(event) {
  event.preventDefault();
  $('auth-error').hidden = true;
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) return authError('Google sign-in did not load. Reload the page and try again.');
  let id;
  try { id = trackerId($('sheet-link').value); }
  catch (err) { return authError(err.message); }
  const clientId = $('client-id').value.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) return authError('Enter a valid Google OAuth web client ID.');
  const client = oauth.initTokenClient({
    client_id: clientId,
    scope: SCOPE,
    callback(response) {
      if (response.error || !response.access_token || !oauth.hasGrantedAllScopes(response, SCOPE)) {
        return authError('Google Sheets read access was not granted. Choose an account and allow read access to continue.');
      }
      resetConnection();
      Object.assign(state, { sheet: id, token: response.access_token, deadline: Date.now() + Number(response.expires_in) * 1000 });
      try { localStorage.setItem('cdd-leave-settings', JSON.stringify({ sheet: id, clientId })); } catch { /* Connection still works. */ }
      $('connection-dialog').close();
      sync();
    },
    error_callback(error) {
      authError(error.type === 'popup_failed_to_open' ? 'Allow the Google sign-in popup and try again.' : 'Google sign-in closed before the connection finished.');
    },
  });
  client.requestAccessToken({ prompt: state.sheet === id ? '' : 'select_account' });
}

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
$('site-origin').textContent = location.origin;
try {
  const settings = JSON.parse(localStorage.getItem('cdd-leave-settings')) || {};
  if (settings.sheet) $('sheet-link').value = `https://docs.google.com/spreadsheets/d/${settings.sheet}/edit`;
  if (settings.clientId) $('client-id').value = settings.clientId;
} catch { /* Settings are optional. */ }
document.querySelectorAll('[data-connect]').forEach(button => button.addEventListener('click', () => {
  $('auth-error').hidden = true;
  $('disconnect').hidden = state.isDemo && !state.token;
  $('connection-dialog').showModal();
}));
$('close-dialog').addEventListener('click', () => $('connection-dialog').close());
$('close-date-dialog').addEventListener('click', () => $('date-dialog').close());
$('date-dialog').addEventListener('close', () => {
  const trigger = $(`day-${state.calendarDate}`);
  state.calendarDate = '';
  $('date-dialog-content').replaceChildren();
  trigger?.focus({ preventScroll: true });
});
$('disconnect').addEventListener('click', () => {
  resetConnection();
  $('connection-dialog').close();
});
$('connection-form').addEventListener('submit', connect);
$('refresh').addEventListener('click', () => { clearTimeout(state.timer); sync(); });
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
