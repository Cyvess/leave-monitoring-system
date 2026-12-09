const year = 2026;
const sections = ['Administration', 'Employee Services', 'Operations', 'Training'];
const names = [
  'Amara Reyes', 'Gabriel Santos', 'Elena Cruz', 'Mateo Garcia', 'Inez Ramos', 'Luca Flores',
  'Rina Mendoza', 'Adrian Bautista', 'Sofia Aquino', 'Nico Rivera', 'Mira Tan', 'Tomas Lim',
];
const employees = names.map((name, i) => ({ id: `demo-${i}`, name, section: sections[i % sections.length] }));
const types = [
  ['Vacation leave', '#b6d7a8'], ['Offset', '#ffe599'], ['Sick leave', '#f4cccc'],
  ['CTO', '#a4c2f4'], ['Wellness leave', '#dfb544'], ['Forced leave', '#c66a70'],
  ['Special privilege leave', '#46bdc6'], ['Absent', '#8e7cc3'],
].map(([label, color]) => ({ label, color }));

const dates = Array.from({ length: 365 }, (_, i) => {
  const day = new Date(Date.UTC(year, 0, i + 1));
  return { date: day.toISOString().slice(0, 10), month: day.getUTCMonth() + 1, holiday: false };
}).filter(({ date }) => ![0, 6].includes(new Date(date).getUTCDay()));

const monthly = [8, 12, 10, 16, 21, 15, 18, 16, 12, 21, 15, 24];
const weights = [0, 1, 0, 2, 3, 4, 0, 2, 7, 1, 6, 0, 5, 2, 3, 0, 7];
const entries = monthly.flatMap((count, month) => {
  const days = dates.filter(date => date.month === month + 1 &&
    (month < 11 || Number(date.date.slice(-2)) <= 9));
  return Array.from({ length: count }, (_, index) => {
    const employee = employees[(index + month * 3) % employees.length];
    const type = types[weights[(index + month) % weights.length]];
    return {
      employeeId: employee.id, date: days[(index * 3 + Math.floor(index / employees.length)) % days.length].date,
      type: type.label, color: type.color, hours: (index + month) % 19 === 0 ? 4 : null,
      cell: `D${14 + index}`,
    };
  });
});

export const preview = {
  title: 'Demo data',
  years: [{
    year, sheetId: 0, dates, employees, entries, types, issues: [],
  }],
};
