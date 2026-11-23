import { AssignmentStatus } from '../generated/prisma/client';
import {
  countAssignments,
  isCompletedOnTime,
  resolveAccessState,
  resolveAssignmentState,
  resolveTrackingState,
} from './assignment-state';
import { AssignmentFacts } from './assignment.types';

describe('assignment-state', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const pastDue = new Date('2026-11-19T12:00:00Z');
  const futureDue = new Date('2026-11-25T12:00:00Z');

  const buildFacts = (overrides: Partial<AssignmentFacts> = {}): AssignmentFacts => ({
    status: AssignmentStatus.in_progress,
    completedAt: null,
    dueAt: futureDue,
    hasEnablingTeam: true,
    attemptsUsed: 0,
    maxAttempts: 3,
    ...overrides,
  });

  const completedFacts = (completedAt: Date, dueAt: Date | null) =>
    buildFacts({ status: AssignmentStatus.completed, completedAt, dueAt });

  describe('resolveTrackingState', () => {
    it('marca como revocada una asignación sin equipo activo', () => {
      expect(resolveTrackingState(buildFacts({ hasEnablingTeam: false }), now)).toBe('revoked');
    });

    it('prioriza revocada aunque esté completada', () => {
      const facts = { ...completedFacts(pastDue, futureDue), hasEnablingTeam: false };
      expect(resolveTrackingState(facts, now)).toBe('revoked');
    });

    it('marca como completada aunque el plazo ya venció', () => {
      expect(resolveTrackingState(completedFacts(now, pastDue), now)).toBe('completed');
    });

    it('marca como vencida una asignación incompleta con plazo pasado', () => {
      expect(resolveTrackingState(buildFacts({ dueAt: pastDue }), now)).toBe('overdue_incomplete');
    });

    it('marca como vencida una asignación cuyo plazo es justo ahora', () => {
      expect(resolveTrackingState(buildFacts({ dueAt: now }), now)).toBe('overdue_incomplete');
    });

    it('marca como activa una asignación incompleta dentro del plazo', () => {
      expect(resolveTrackingState(buildFacts(), now)).toBe('active');
    });

    it('marca como activa una asignación incompleta sin plazo', () => {
      expect(resolveTrackingState(buildFacts({ dueAt: null }), now)).toBe('active');
    });
  });

  describe('resolveAccessState', () => {
    it.each([
      ['revoked', 'revoked'],
      ['overdue_incomplete', 'overdue_read_only'],
      ['completed', 'active'],
      ['active', 'active'],
    ] as const)('traduce %s a %s', (tracking, expected) => {
      expect(resolveAccessState(tracking)).toBe(expected);
    });
  });

  describe('isCompletedOnTime', () => {
    it('acepta una completada antes del plazo', () => {
      expect(isCompletedOnTime(completedFacts(pastDue, futureDue))).toBe(true);
    });

    it('acepta una completada justo en el plazo', () => {
      expect(isCompletedOnTime(completedFacts(pastDue, pastDue))).toBe(true);
    });

    it('acepta una completada sin plazo', () => {
      expect(isCompletedOnTime(completedFacts(pastDue, null))).toBe(true);
    });

    it('rechaza una completada tarde', () => {
      expect(isCompletedOnTime(completedFacts(futureDue, pastDue))).toBe(false);
    });

    it('rechaza una incompleta', () => {
      expect(isCompletedOnTime(buildFacts({ dueAt: null }))).toBe(false);
    });

    it('rechaza una completada sin fecha de término', () => {
      expect(
        isCompletedOnTime(buildFacts({ status: AssignmentStatus.completed, completedAt: null })),
      ).toBe(false);
    });
  });

  describe('resolveAssignmentState', () => {
    it('deja ver y rendir una asignación activa con intentos', () => {
      expect(resolveAssignmentState(buildFacts(), now)).toEqual({
        tracking: 'active',
        accessState: 'active',
        canViewMaterials: true,
        canTakeEvaluation: true,
        completedOnTime: false,
      });
    });

    it('permite intentos ilimitados cuando maxAttempts es null', () => {
      const facts = buildFacts({ attemptsUsed: 10, maxAttempts: null });
      expect(resolveAssignmentState(facts, now).canTakeEvaluation).toBe(true);
    });

    it('impide rendir si se agotaron los intentos', () => {
      const facts = buildFacts({ attemptsUsed: 3, maxAttempts: 3 });
      expect(resolveAssignmentState(facts, now)).toMatchObject({
        accessState: 'active',
        canViewMaterials: true,
        canTakeEvaluation: false,
      });
    });

    it('deja una vencida en solo lectura', () => {
      expect(resolveAssignmentState(buildFacts({ dueAt: pastDue }), now)).toEqual({
        tracking: 'overdue_incomplete',
        accessState: 'overdue_read_only',
        canViewMaterials: true,
        canTakeEvaluation: false,
        completedOnTime: false,
      });
    });

    it('mantiene activa una completada tarde, sin evaluación y fuera de plazo', () => {
      expect(resolveAssignmentState(completedFacts(now, pastDue), now)).toEqual({
        tracking: 'completed',
        accessState: 'active',
        canViewMaterials: true,
        canTakeEvaluation: false,
        completedOnTime: false,
      });
    });

    it('marca a tiempo una completada antes del plazo', () => {
      expect(resolveAssignmentState(completedFacts(pastDue, futureDue), now)).toMatchObject({
        tracking: 'completed',
        completedOnTime: true,
      });
    });

    it('bloquea una revocada aunque esté completada a tiempo', () => {
      const facts = { ...completedFacts(pastDue, futureDue), hasEnablingTeam: false };
      expect(resolveAssignmentState(facts, now)).toEqual({
        tracking: 'revoked',
        accessState: 'revoked',
        canViewMaterials: false,
        canTakeEvaluation: false,
        completedOnTime: true,
      });
    });
  });

  describe('countAssignments', () => {
    it('devuelve ceros si no hay asignaciones', () => {
      expect(countAssignments([])).toEqual({
        assigned: 0,
        completed: 0,
        overdueIncomplete: 0,
        active: 0,
      });
    });

    it('cuenta cada estado sin incluir las revocadas', () => {
      expect(
        countAssignments([
          'completed',
          'completed',
          'overdue_incomplete',
          'active',
          'revoked',
          'revoked',
        ]),
      ).toEqual({ assigned: 4, completed: 2, overdueIncomplete: 1, active: 1 });
    });
  });
});
