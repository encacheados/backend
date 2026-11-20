import { AssignmentFacts } from '../assignments/assignment.types';
import { AssignmentStatus, ReminderKind } from '../generated/prisma/client';
import { pickReminderKind } from './reminder-selection';

describe('pickReminderKind', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const MS_PER_DAY = 24 * 3_600_000;
  const inDays = (days: number) => new Date(now.getTime() + days * MS_PER_DAY);

  const buildFacts = (overrides: Partial<AssignmentFacts> = {}): AssignmentFacts => ({
    status: AssignmentStatus.in_progress,
    completedAt: null,
    dueAt: inDays(10),
    hasEnablingTeam: true,
    attemptsUsed: 0,
    maxAttempts: 3,
    ...overrides,
  });

  const pick = (overrides: Partial<AssignmentFacts> = {}, userActive = true) =>
    pickReminderKind(buildFacts(overrides), userActive, now);

  it('no avisa si faltan más de 7 días', () => {
    expect(pick({ dueAt: new Date(inDays(7).getTime() + 1) })).toBeNull();
  });

  it('avisa a 7 días justo en el borde de 7 días', () => {
    expect(pick({ dueAt: inDays(7) })).toBe(ReminderKind.due_in_7_days);
  });

  it('avisa a 7 días si falta poco más de 1 día', () => {
    expect(pick({ dueAt: new Date(inDays(1).getTime() + 1) })).toBe(ReminderKind.due_in_7_days);
  });

  it('avisa a 1 día justo en el borde de 1 día', () => {
    expect(pick({ dueAt: inDays(1) })).toBe(ReminderKind.due_in_1_day);
  });

  it('avisa a 1 día si falta menos de 1 día', () => {
    expect(pick({ dueAt: new Date(now.getTime() + 1) })).toBe(ReminderKind.due_in_1_day);
  });

  it('avisa que venció cuando el plazo es justo ahora', () => {
    expect(pick({ dueAt: now })).toBe(ReminderKind.overdue);
  });

  it('avisa que venció cuando el plazo ya pasó', () => {
    expect(pick({ dueAt: inDays(-3) })).toBe(ReminderKind.overdue);
  });

  it('no avisa si completó tarde', () => {
    const facts = { status: AssignmentStatus.completed, completedAt: now, dueAt: inDays(-3) };
    expect(pick(facts)).toBeNull();
  });

  it('no avisa si completó a tiempo y el plazo está cerca', () => {
    const facts = { status: AssignmentStatus.completed, completedAt: now, dueAt: inDays(1) };
    expect(pick(facts)).toBeNull();
  });

  it('no avisa si la asignación está revocada', () => {
    expect(pick({ hasEnablingTeam: false, dueAt: inDays(1) })).toBeNull();
  });

  it('no avisa si el usuario está desactivado', () => {
    expect(pick({ dueAt: inDays(1) }, false)).toBeNull();
  });

  it('no avisa si el curso no tiene plazo', () => {
    expect(pick({ dueAt: null })).toBeNull();
  });
});
