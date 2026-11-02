import { buildTimeline } from './seed-content';
import { SeedProgress } from './seed-content-data';

const DAY = 86_400_000;
const now = new Date('2026-11-01T12:00:00Z');
const assignedAt = new Date(now.getTime() - 20 * DAY);
const version = { moduleIds: ['m1', 'm2', 'm3'], passingScore: 70 };
const progress = (p: Partial<SeedProgress>): SeedProgress => ({
  email: 'a@example.com',
  status: 'pending',
  completedModules: 0,
  scores: [],
  ...p,
});

describe('buildTimeline', () => {
  it('pending no tiene inicio, módulos ni intentos', () => {
    expect(buildTimeline(progress({}), assignedAt, now, version)).toEqual({
      startedAt: null,
      completedAt: null,
      modules: [],
      attempts: [],
    });
  });

  it('completed termina en completedDaysAgo con el último intento', () => {
    const timeline = buildTimeline(
      progress({ status: 'completed', completedModules: 3, completedDaysAgo: 5, scores: [40, 90] }),
      assignedAt,
      now,
      version,
    );

    const completedAt = new Date(now.getTime() - 5 * DAY);
    expect(timeline.completedAt).toEqual(completedAt);
    expect(timeline.modules.map((m) => m.moduleId)).toEqual(['m1', 'm2', 'm3']);
    expect(timeline.attempts.map((a) => [a.score, a.passed])).toEqual([
      [40, false],
      [90, true],
    ]);
    expect(timeline.attempts[1].submittedAt).toEqual(completedAt);
  });

  it('in_progress deja el módulo siguiente iniciado y todo antes de ahora', () => {
    const timeline = buildTimeline(
      progress({ status: 'in_progress', completedModules: 1 }),
      assignedAt,
      now,
      version,
    );

    expect(timeline.completedAt).toBeNull();
    expect(timeline.modules).toHaveLength(2);
    expect(timeline.modules[1]).toMatchObject({ moduleId: 'm2', completedAt: null });
    expect(timeline.modules[0].completedAt!.getTime()).toBeLessThan(now.getTime());
  });

  it('las fechas van en orden y respetan los CHECK de la base', () => {
    const timeline = buildTimeline(
      progress({ status: 'completed', completedModules: 3, completedDaysAgo: 0, scores: [100] }),
      assignedAt,
      now,
      version,
    );

    expect(timeline.startedAt!.getTime()).toBeGreaterThanOrEqual(assignedAt.getTime());
    for (const m of timeline.modules) {
      expect(m.completedAt!.getTime()).toBeGreaterThanOrEqual(m.startedAt.getTime());
    }
    for (const a of timeline.attempts) {
      expect(a.submittedAt.getTime()).toBeGreaterThanOrEqual(a.startedAt.getTime());
    }
    expect(timeline.completedAt).toEqual(now);
  });

  it('expired sin avance no tiene inicio', () => {
    expect(buildTimeline(progress({ status: 'expired' }), assignedAt, now, version).startedAt).toBeNull();
  });
});
