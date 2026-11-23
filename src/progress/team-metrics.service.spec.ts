import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { buildActiveCollaboratorWhere } from '../teams/team-members';
import { TeamMetricsService } from './team-metrics.service';

describe('TeamMetricsService', () => {
  let service: TeamMetricsService;
  const tenantPrisma = {
    team: { findUnique: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
  };

  const teamId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const now = new Date('2026-10-25T12:00:00Z');
  const lastWeek = new Date('2026-10-18T12:00:00Z');
  const nextWeek = new Date('2026-11-01T12:00:00Z');

  function member(id: string, name: string) {
    return { membership: { status: 'active', user: { id, name } } };
  }

  function teamCourse(courseId: string, title: string, dueAt: Date | null) {
    return { dueAt, courseVersion: { courseId, course: { title } } };
  }

  function assignment(userId: string, courseId: string, status = 'in_progress', completed = 0) {
    return {
      userId,
      status,
      _count: { moduleProgress: completed },
      courseVersion: { courseId, _count: { modules: 4 } },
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
      providers: [TeamMetricsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(TeamMetricsService);
  });

  it('responde 404 si el equipo no existe en el workspace', async () => {
    tenantPrisma.team.findUnique.mockResolvedValue(null);

    await expect(service.summarize(teamId)).rejects.toThrow(NotFoundException);
    expect(tenantPrisma.courseAssignment.findMany).not.toHaveBeenCalled();
  });

  it('solo considera a los colaboradores activos del equipo', async () => {
    tenantPrisma.team.findUnique.mockResolvedValue({
      id: teamId,
      name: 'Cuadrilla Norte',
      members: [],
      courses: [],
    });

    await service.summarize(teamId);

    expect(tenantPrisma.team.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: teamId },
        select: expect.objectContaining({
          members: expect.objectContaining({ where: buildActiveCollaboratorWhere() }),
        }),
      }),
    );
  });

  it('calcula el estado con el plazo del equipo y busca las asignaciones por curso', async () => {
    tenantPrisma.team.findUnique.mockResolvedValue({
      id: teamId,
      name: 'Cuadrilla Norte',
      members: [member('ana', 'Ana Rojas'), member('bruno', 'Bruno Díaz')],
      courses: [
        teamCourse('safety', 'Seguridad en obra', lastWeek),
        teamCourse('data', 'Datos personales', nextWeek),
      ],
    });
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      assignment('ana', 'safety', 'in_progress', 2),
      assignment('bruno', 'safety', 'completed', 4),
      assignment('ana', 'data'),
    ]);

    const metrics = await service.summarize(teamId);

    expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: { in: ['ana', 'bruno'] },
          courseVersion: { courseId: { in: ['data', 'safety'] } },
        },
      }),
    );
    expect(metrics.team).toEqual({ id: teamId, name: 'Cuadrilla Norte' });
    expect(metrics.summary).toEqual({ assigned: 3, completed: 1, overdueIncomplete: 1, active: 1 });
    expect(metrics.courses.map(({ title }) => title)).toEqual([
      'Datos personales',
      'Seguridad en obra',
    ]);
    expect(metrics.courses[1]).toMatchObject({ completedModules: 6, totalModules: 8 });
    expect(metrics.members[1]).toEqual({
      id: 'bruno',
      name: 'Bruno Díaz',
      status: 'active',
      summary: { assigned: 1, completed: 1, overdueIncomplete: 0, active: 0 },
    });
  });

  it('usa el plazo más tardío si el equipo tiene dos versiones del mismo curso', async () => {
    tenantPrisma.team.findUnique.mockResolvedValue({
      id: teamId,
      name: 'Cuadrilla Norte',
      members: [member('ana', 'Ana Rojas')],
      courses: [
        teamCourse('safety', 'Seguridad en obra', lastWeek),
        teamCourse('safety', 'Seguridad en obra', nextWeek),
      ],
    });
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment('ana', 'safety')]);

    const metrics = await service.summarize(teamId);

    expect(metrics.courses).toHaveLength(1);
    expect(metrics.summary).toMatchObject({ active: 1, overdueIncomplete: 0 });
  });
});
