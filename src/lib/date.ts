/** Local-timezone YYYY-MM-DD, so "today" matches the user's own day, not UTC. */
export function isoDate(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function todayISODate(): string {
  return isoDate(new Date());
}

export function addDays(isoDateString: string, days: number): string {
  const [year, month, day] = isoDateString.split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return isoDate(date);
}

/** Inclusive day number: start_date itself is day 1. */
export function dayNumber(startDate: string, onDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [oy, om, od] = onDate.split('-').map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const on = Date.UTC(oy, om - 1, od);
  return Math.round((on - start) / 86_400_000) + 1;
}

/** Monday of the week containing this date — used for once-per-week tasks
 * (e.g. 75 Soft's active recovery day), which reset every Monday morning. */
export function weekStartDate(isoDateString: string): string {
  const [year, month, day] = isoDateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = date.getDay(); // 0 = Sunday, 1 = Monday, ... 6 = Saturday
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
  return addDays(isoDateString, diffToMonday);
}
