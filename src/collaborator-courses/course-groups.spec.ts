import { compareByDueAtAndTitle, pickCourseGroup, resolveBlockedReason } from './course-groups';

describe('course-groups', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const yesterday = new Date('2026-11-19T12:00:00Z');
  const tomorrow = new Date('2026-11-21T12:00:00Z');
  const standing = (overrides: object = {}) => ({
    status: 'in_progress' as const,
    dueAt: tomorrow,
    attemptsUsed: 0,
    maxAttempts: 3,
    ...overrides,
  });

  describe('resolveBlockedReason', () => {
    it('no bloquea un curso vigente con intentos disponibles', () => {
      expect(resolveBlockedReason(standing(), now)).toBeNull();
    });

    it('bloquea por plazo vencido', () => {
      expect(resolveBlockedReason(standing({ dueAt: yesterday }), now)).toBe('past_due');
    });

    it('bloquea por intentos agotados', () => {
      expect(resolveBlockedReason(standing({ attemptsUsed: 3 }), now)).toBe('attempts_exhausted');
    });

    it('sin máximo de intentos nunca los agota', () => {
      const unlimited = standing({ attemptsUsed: 10, maxAttempts: null });

      expect(resolveBlockedReason(unlimited, now)).toBeNull();
    });

    it('sin plazo nunca vence', () => {
      expect(resolveBlockedReason(standing({ dueAt: null }), now)).toBeNull();
    });

    it('un curso completado nunca está bloqueado', () => {
      const completed = standing({ status: 'completed', dueAt: yesterday, attemptsUsed: 3 });

      expect(resolveBlockedReason(completed, now)).toBeNull();
    });
  });

  describe('pickCourseGroup', () => {
    it.each([
      ['completed', null, 'completed'],
      ['pending', null, 'inProgress'],
      ['in_progress', null, 'inProgress'],
      ['pending', 'past_due', 'blocked'],
      ['in_progress', 'attempts_exhausted', 'blocked'],
    ] as const)('%s con bloqueo %s va en %s', (status, reason, group) => {
      expect(pickCourseGroup(status, reason)).toBe(group);
    });
  });

  describe('compareByDueAtAndTitle', () => {
    it('ordena por plazo, deja al final los sin plazo y desempata por título', () => {
      const courses = [
        { title: 'B', dueAt: null },
        { title: 'C', dueAt: tomorrow },
        { title: 'A', dueAt: null },
        { title: 'D', dueAt: yesterday },
      ];

      expect(courses.sort(compareByDueAtAndTitle).map(({ title }) => title)).toEqual([
        'D',
        'C',
        'A',
        'B',
      ]);
    });
  });
});
