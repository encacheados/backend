import { UserStatus } from '../generated/prisma/client';
import { TeamAssignmentRecord } from './progress.types';
import { buildTeamMetrics } from './team-metrics';

describe('buildTeamMetrics', () => {
  const ana = { id: 'ana', name: 'Ana Rojas', status: UserStatus.active };
  const bruno = { id: 'bruno', name: 'Bruno Díaz', status: UserStatus.active };
  const safety = { courseId: 'safety', title: 'Seguridad en obra' };
  const data = { courseId: 'data', title: 'Protección de datos' };

  function record(overrides: Partial<TeamAssignmentRecord>): TeamAssignmentRecord {
    return {
      userId: ana.id,
      courseId: safety.courseId,
      state: 'active',
      completedModules: 0,
      totalModules: 5,
      ...overrides,
    };
  }

  it('cuenta el resumen, suma módulos por curso y resume a cada integrante', () => {
    const records = [
      record({ state: 'completed', completedModules: 5 }),
      record({ userId: bruno.id, completedModules: 3 }),
      record({ courseId: data.courseId, state: 'overdue_incomplete', totalModules: 2 }),
    ];

    expect(buildTeamMetrics([ana, bruno], [safety, data], records)).toEqual({
      summary: { assigned: 3, completed: 1, overdueIncomplete: 1, active: 1 },
      courses: [
        {
          ...safety,
          completedModules: 8,
          totalModules: 10,
          assigned: 2,
          completed: 1,
          overdueIncomplete: 0,
          active: 1,
        },
        {
          ...data,
          completedModules: 0,
          totalModules: 2,
          assigned: 1,
          completed: 0,
          overdueIncomplete: 1,
          active: 0,
        },
      ],
      members: [
        { ...ana, summary: { assigned: 2, completed: 1, overdueIncomplete: 1, active: 0 } },
        { ...bruno, summary: { assigned: 1, completed: 0, overdueIncomplete: 0, active: 1 } },
      ],
    });
  });

  it('deja en cero al integrante y al curso sin asignaciones', () => {
    const zero = { assigned: 0, completed: 0, overdueIncomplete: 0, active: 0 };

    expect(buildTeamMetrics([ana], [safety], [])).toEqual({
      summary: zero,
      courses: [{ ...safety, completedModules: 0, totalModules: 0, ...zero }],
      members: [{ ...ana, summary: zero }],
    });
  });
});
