import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { MeMetricsService } from './me-metrics.service';

describe('MeMetricsService', () => {
  let service: MeMetricsService;
  const tenantPrisma = { courseAssignment: { findMany: jest.fn() } };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const now = new Date('2026-10-25T12:00:00Z');
  const nextWeek = new Date('2026-11-01T12:00:00Z');
  const tomorrow = new Date('2026-10-26T12:00:00Z');
  const lastWeek = new Date('2026-10-18T12:00:00Z');
  const north = { id: 'team-north', name: 'Cuadrilla Norte' };

  interface AssignmentOptions {
    id: number;
    status?: string;
    completedAt?: Date | null;
    completedModules?: number;
    totalModules?: number;
    teamDueDates?: (Date | null)[];
  }

  function assignment({
    id,
    status = 'in_progress',
    completedAt = null,
    completedModules = 1,
    totalModules = 4,
    teamDueDates = [nextWeek],
  }: AssignmentOptions) {
    return {
      id: BigInt(id),
      status,
      startedAt: lastWeek,
      completedAt,
      _count: { moduleProgress: completedModules, attempts: 0 },
      courseVersion: {
        id: `version-${id}`,
        maxAttempts: null,
        course: { id: `course-${id}`, title: `Curso ${id}` },
        _count: { modules: totalModules },
        teamCourses: teamDueDates.map((dueAt) => ({ dueAt, team: north })),
      },
    };
  }

  beforeAll(() => {
    jest.useFakeTimers({ now, doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      providers: [MeMetricsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(MeMetricsService);
  });

  it('responde ceros y sin cursos cuando el usuario no tiene asignaciones', async () => {
    await expect(service.summarizeForUser(userId)).resolves.toEqual({
      summary: { assigned: 0, completed: 0, overdueIncomplete: 0, active: 0 },
      courses: [],
    });
  });

  it('busca todas las asignaciones del usuario', async () => {
    await service.summarizeForUser(userId);

    expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId } }),
    );
  });

  it('devuelve el avance de cada curso con su estado', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment({ id: 1 })]);

    await expect(service.summarizeForUser(userId)).resolves.toEqual({
      summary: { assigned: 1, completed: 0, overdueIncomplete: 0, active: 1 },
      courses: [
        {
          courseId: 'course-1',
          courseVersionId: 'version-1',
          assignmentId: '1',
          title: 'Curso 1',
          state: 'active',
          completedModules: 1,
          totalModules: 4,
          progressPercentage: 25,
          dueAt: nextWeek,
        },
      ],
    });
  });

  it('cuenta cada estado una vez y assigned es la suma sin revocadas', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      assignment({ id: 1 }),
      assignment({ id: 2, status: 'completed', completedAt: lastWeek, completedModules: 4 }),
      assignment({ id: 3, teamDueDates: [lastWeek] }),
      assignment({ id: 4, teamDueDates: [] }),
    ]);

    const { summary } = await service.summarizeForUser(userId);

    expect(summary).toEqual({ assigned: 3, completed: 1, overdueIncomplete: 1, active: 1 });
  });

  it('omite los cursos revocados y ordena por fecha límite, sin plazo al final', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      assignment({ id: 1, teamDueDates: [null] }),
      assignment({ id: 2, teamDueDates: [] }),
      assignment({ id: 3, teamDueDates: [nextWeek] }),
      assignment({ id: 4, teamDueDates: [tomorrow] }),
    ]);

    const { courses } = await service.summarizeForUser(userId);

    expect(courses.map(({ assignmentId }) => assignmentId)).toEqual(['4', '3', '1']);
  });
});
