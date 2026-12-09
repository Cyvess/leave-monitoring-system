const MONTHS = 'january february march april may june july august september october november december'.split(' ');
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const GRID_FIELDS = 'sheets(properties(title,sheetId),data(rowData(values(formattedValue,effectiveFormat(backgroundColor)))))';

export function trackerId(input) {
  const text = input.trim();
  const id = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(text)?.[1] || text;
  if (!/^[\w-]{20,}$/.test(id)) throw new Error('Enter a Google Sheets link or spreadsheet ID.');
  return id;
}

export async function readTracker(id, token, signal) {
  const get = async (path, parameters) => {
    const query = new URLSearchParams(parameters);
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
      cache: 'no-store',
    });
    if (response.ok) return response.json();
    const error = new Error({
      401: 'Google access expired. Reconnect to continue live updates.',
      403: 'Google denied access. Check that the Sheets API is enabled and your account can open this sheet.',
      404: 'Google could not find this spreadsheet. Check the link and your access.',
      429: 'Google is limiting requests. The dashboard will retry automatically.',
    }[response.status] || 'Google Sheets is temporarily unavailable. The dashboard will retry automatically.');
    error.status = response.status;
    throw error;
  };
  const metadata = await get('', {
    fields: 'properties(title),sheets(properties(title,sheetType,gridProperties(columnCount,rowCount)),merges)',
  });
  const yearSheets = (metadata.sheets || []).filter(sheet => sheet.properties.sheetType === 'GRID' &&
    /^20\d{2}$/.test(sheet.properties.title));
  if (!yearSheets.length) throw new Error('No year tabs were found. Name each calendar tab with its four-digit year.');

  const roster = await get('/values:batchGet', [
    ...yearSheets.map(sheet => ['ranges', `'${sheet.properties.title}'!A:B`]),
    ['valueRenderOption', 'FORMATTED_VALUE'],
  ]);
  const ranges = yearSheets.map((sheet, index) => {
    const { columnCount, rowCount } = sheet.properties.gridProperties;
    const lastRow = Math.min(rowCount, Math.max(12, roster.valueRanges[index].values?.length || 0));
    return ['ranges', `'${sheet.properties.title}'!A1:${columnName(columnCount - 1)}${lastRow}`];
  });
  const grid = await get('', [...ranges, ['fields', GRID_FIELDS]]);
  const mergesByYear = new Map(yearSheets.map(sheet => [sheet.properties.title, sheet.merges]));
  return {
    title: metadata.properties.title,
    syncedAt: new Date().toISOString(),
    url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
    years: grid.sheets.map(sheet => parseYear({ ...sheet, merges: mergesByYear.get(sheet.properties.title) })),
  };
}

function columnName(index) {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label;
  }
  return label;
}

export function parseYear(sheet) {
  const { title, sheetId } = sheet.properties;
  const year = Number(title);
  const rows = sheet.data?.[0]?.rowData || [];
  const rowCells = index => rows[index]?.values || [];
  const value = (row, col) => String(rowCells(row)[col]?.formattedValue ?? '').trim();
  const color = (row, col) => {
    const rgb = rowCells(row)[col]?.effectiveFormat?.backgroundColor;
    if (!rgb) return '';
    return '#' + [rgb.red, rgb.green, rgb.blue]
      .map(part => Math.round((part || 0) * 255).toString(16).padStart(2, '0')).join('');
  };
  const result = { year, sheetId, dates: [], employees: [], entries: [], types: [], issues: [] };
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
    const ref = `${columnName(col)}${dayRow + 1}`;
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
    issue(`${columnName(date.col)}${dayRow + 1}`, 'The same calendar date appears in multiple columns. Column excluded.');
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
      const cell = `${columnName(col)}${row + 1}`;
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
