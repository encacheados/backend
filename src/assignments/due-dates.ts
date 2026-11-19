export const MIN_DUE_NOTICE_HOURS = 24;

const MIN_DUE_NOTICE_MS = MIN_DUE_NOTICE_HOURS * 3_600_000;

export function hasMinimumNotice(dueAt: Date | null, now: Date = new Date()): boolean {
  return dueAt === null || dueAt.getTime() >= now.getTime() + MIN_DUE_NOTICE_MS;
}
