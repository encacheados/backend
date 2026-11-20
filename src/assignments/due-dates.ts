export const MIN_DUE_NOTICE_HOURS = 24;

const MIN_DUE_NOTICE_MS = MIN_DUE_NOTICE_HOURS * 3_600_000;

export function hasMinimumNotice(dueAt: Date | null, now: Date = new Date()): boolean {
  return dueAt === null || dueAt.getTime() >= now.getTime() + MIN_DUE_NOTICE_MS;
}


export function resolveEffectiveDueAt(teamDueDates: (Date | null)[]): Date | null {
  if (hasUnlimitedDueAt(teamDueDates)) return null;
  const times = teamDueDates.filter(isDate).map((dueAt) => dueAt.getTime());
  return new Date(Math.max(...times));
}

export function isPastDue(dueAt: Date | null, now: Date = new Date()): boolean {
  return dueAt !== null && dueAt.getTime() <= now.getTime();
}

function hasUnlimitedDueAt(teamDueDates: (Date | null)[]): boolean {
  return teamDueDates.length === 0 || teamDueDates.includes(null);
}

function isDate(dueAt: Date | null): dueAt is Date {
  return dueAt !== null;
}

export function compareDueDates(a: Date | null, b: Date | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.getTime() - b.getTime();
}
