/** Selling days on a real calendar. Sundays do not count. */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local date, never UTC: at 00:30 in Rotterdam it is already the new day. */
export function toIso(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Noon, so a clock change never moves the date. */
function fromIso(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function nextSellingDate(date: Date): Date {
  const next = new Date(date);
  do next.setDate(next.getDate() + 1);
  while (next.getDay() === 0);
  return next;
}

export function dateOfDay(todayIso: string, day: number): Date {
  let date = fromIso(todayIso);
  if (date.getDay() === 0) date = nextSellingDate(date);
  for (let i = 0; i < day; i++) date = nextSellingDate(date);
  return date;
}

/** Selling days from one date to a later one. Zero when it is not later. */
export function sellingDaysBetween(fromDate: string, toDate: string): number {
  const end = dateOfDay(toDate, 0).getTime();
  let date = dateOfDay(fromDate, 0);
  let days = 0;
  while (date.getTime() < end) {
    date = nextSellingDate(date);
    days++;
  }
  return days;
}

/** "Mon 4 Jan" */
export function dayLabel(todayIso: string, day: number): string {
  const date = dateOfDay(todayIso, Math.max(0, day));
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** The selling day during which stock ends: 4.5 ends on day 4, and 5.0 was enough for all of day 4. */
export const lastDayOf = (moment: number): number => Math.max(0, Math.ceil(moment - 1e-6) - 1);
