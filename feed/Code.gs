const MONTHS = 'january february march april may june july august september october november december'.split(' ');
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const GRID_FIELDS = 'sheets(properties(title),data(rowData(values(formattedValue,effectiveFormat(backgroundColor)))))';
const CACHE_KEY = 'public-leave-feed-v2';
const CACHE_SECONDS = 5;

function doGet() {
  try {
    const cache = CacheService.getScriptCache();
    const cached = cache.get(CACHE_KEY);
    if (cached) return json_(cached);
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(4000)) return json_(JSON.stringify({ error: 'The leave feed is busy.' }));
    try {
      const refreshed = cache.get(CACHE_KEY);
      if (refreshed) return json_(refreshed);
      const payload = JSON.stringify(readTracker_());
      if (Utilities.newBlob(payload).getBytes().length < 95000) cache.put(CACHE_KEY, payload, CACHE_SECONDS);
      return json_(payload);
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(error.message);
    return json_(JSON.stringify({ error: 'The leave feed is temporarily unavailable.' }));
  }
}

function json_(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

function readTracker_() {
  const id = PropertiesService.getScriptProperties().getProperty('TRACKER_SHEET_ID');
  if (!id) throw new Error('Set TRACKER_SHEET_ID in the script properties.');
  const metadata = Sheets.Spreadsheets.get(id, {
    fields: 'sheets(properties(title,sheetType,gridProperties(columnCount,rowCount)),merges)',
  });
  const yearSheets = (metadata.sheets || []).filter(sheet => sheet.properties.sheetType === 'GRID' &&
    /^20\d{2}$/.test(sheet.properties.title));
  if (!yearSheets.length) throw new Error('No year tabs were found. Name each calendar tab with its four-digit year.');

  const roster = Sheets.Spreadsheets.Values.batchGet(id, {
    ranges: yearSheets.map(sheet => `'${sheet.properties.title}'!A:B`),
    valueRenderOption: 'FORMATTED_VALUE',
  });
  const ranges = yearSheets.map((sheet, index) => {
    const { columnCount, rowCount } = sheet.properties.gridProperties;
    const lastRow = Math.min(rowCount, Math.max(12, roster.valueRanges[index].values?.length || 0));
    return `'${sheet.properties.title}'!A1:${columnName_(columnCount - 1)}${lastRow}`;
  });
  const grid = Sheets.Spreadsheets.get(id, { ranges, fields: GRID_FIELDS });
  const mergesByYear = new Map(yearSheets.map(sheet => [sheet.properties.title, sheet.merges]));
  return {
    syncedAt: new Date().toISOString(),
    years: grid.sheets.map(sheet => parseYear_({ ...sheet, merges: mergesByYear.get(sheet.properties.title) })),
  };
}

function columnName_(index) {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label;
  }
  return label;
}

function parseYear_(sheet) {
  const year = Number(sheet.properties.title);
  const rows = sheet.data?.[0]?.rowData || [];
  const rowCells = index => rows[index]?.values || [];
  const value = (row, col) => String(rowCells(row)[col]?.formattedValue ?? '').trim();
  const color = (row, col) => {
    const rgb = rowCells(row)[col]?.effectiveFormat?.backgroundColor;
    if (!rgb) return '';
    return '#' + [rgb.red, rgb.green, rgb.blue]
      .map(part => Math.round((part || 0) * 255).toString(16).padStart(2, '0')).join('');
  };
  const result = { year, dates: [], employees: [], entries: [], types: [], issues: [] };
  const issue = (cell, message) => result.issues.push({ cell, message });
  const monthRow = rows.findIndex((_, index) => value(index, 0).toLowerCase() === 'month');
  if (monthRow < 0 || value(monthRow + 1, 0).toLowerCase() !== 'date' ||
      value(monthRow + 2, 0).toLowerCase() !== 'day') {
    issue('A1', 'Could not find the consecutive Month, Date and Day rows.');
    return result;
  }

  const dayRow = monthRow + 2;
  const employeeHeader = rows.findIndex((_, index) =>
    index > dayRow && /^name of employees$/i.test(value(index, 0)));
  const employeeStart = employeeHeader < 0 ? dayRow + 1 : employeeHeader + 1;
  const types = new Map();
  for (let row = 0; row < monthRow; row++) {
    const label = value(row, 1);
    const fill = color(row, 1);
    if (label && fill && fill !== '#ffffff') types.set(fill, { label, color: fill });
  }
  result.types = [...types.values()];
  if (!types.size) issue('B1', 'No colored leave legend was found above the calendar.');

  const candidates = [];
  const occurrences = new Map();
  let month = -1;
  const columns = Math.max(...[monthRow, monthRow + 1, dayRow].map(index => rowCells(index).length));
  for (let col = 2; col < columns; col++) {
    const label = value(monthRow, col);
    if (label) {
      const match = /^([a-z]+)\s+(\d{4})$/i.exec(label);
      month = match && Number(match[2]) === year ? MONTHS.indexOf(match[1].toLowerCase()) : -1;
    }
    const dayText = value(monthRow + 1, col);
    if (!dayText) continue;
    const day = Number(dayText);
    const date = new Date(Date.UTC(year, month, day));
    const ref = `${columnName_(col)}${dayRow + 1}`;
    if (month < 0 || !Number.isInteger(day) || date.getUTCMonth() !== month ||
        value(dayRow, col).toUpperCase().slice(0, 3) !== WEEKDAYS[date.getUTCDay()]) {
      issue(ref, 'Date and weekday do not match the calendar. Column excluded.');
      continue;
    }
    const iso = date.toISOString().slice(0, 10);
    const mergedHoliday = (sheet.merges || []).find(merge =>
      merge.startColumnIndex >= 2 && merge.startColumnIndex <= col && merge.endColumnIndex > col &&
      merge.startRowIndex >= dayRow + 1 &&
      (merge.startRowIndex === employeeHeader || merge.endRowIndex - merge.startRowIndex > 1));
    candidates.push({ col, date: iso, month: month + 1, holiday: Boolean(mergedHoliday) });
    occurrences.set(iso, (occurrences.get(iso) || 0) + 1);
  }
  const dates = candidates.filter(date => {
    if (occurrences.get(date.date) === 1) return true;
    issue(`${columnName_(date.col)}${dayRow + 1}`, 'The same calendar date appears in multiple columns. Column excluded.');
    return false;
  });
  result.dates = dates.map(({ date, month, holiday }) => ({ date, month, holiday }));

  const inheritedFills = new Set(['', '#ffffff', '#bdbdbd']);
  let section = '';
  for (let row = employeeStart; row < rows.length; row++) {
    const left = value(row, 0);
    const heading = /^section\s*:\s*(.+)$/i.exec(left);
    if (heading) {
      section = heading[1].trim();
      continue;
    }
    const name = value(row, 1);
    if (!section || !name) continue;
    const employee = { id: `${year}-${row + 1}`, name, section };
    result.employees.push(employee);
    for (const { col, date, holiday } of dates) {
      if (holiday) continue;
      const fill = color(row, col);
      const annotation = value(row, col);
      const cell = `${columnName_(col)}${row + 1}`;
      if (fill && fill === color(dayRow, col)) {
        if (annotation) issue(cell, 'Text appears on a calendar-wide fill. Leave type is unclear.');
        continue;
      }
      const type = types.get(fill) || (fill === '#980000' ? types.get('#990000') : undefined);
      if (!type) {
        if (annotation || !inheritedFills.has(fill)) {
          issue(cell, annotation ? 'Cell text has no matching leave color.' : 'Fill does not match the leave legend.');
        }
        continue;
      }
      let hours = null;
      if (annotation) {
        const match = /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)$/i.exec(annotation);
        if (!match || Number(match[1]) <= 0) {
          issue(cell, 'The amount in this colored cell is unclear. Check it in the sheet.');
          continue;
        }
        hours = Number(match[1]);
      }
      result.entries.push({ employeeId: employee.id, date, type: type.label, color: type.color, hours, cell });
    }
  }
  return result;
}
