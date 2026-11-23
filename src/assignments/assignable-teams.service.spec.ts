import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { AssignableTeamsService } from './assignable-teams.service';

describe('AssignableTeamsService', () => {
  let service: AssignableTeamsService;
  const tenantPrisma = {
    course: { findMany: jest.fn() },
    team: { findMany: jest.fn() },
    teamCourse: { findMany: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
  };
  const activeCollaborator = {
    leftAt: null,
    membership: { status: 'active', role: 'collaborator' },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.course.findMany.mockResolvedValue([
      { id: 'course-1', versions: [{ id: 'version-1' }] },
    ]);
    tenantPrisma.team.findMany.mockResolvedValue([
      {
        id: 'team-north',
        name: 'Cuadrilla Norte',
        members: [{ userId: 'ana' }, { userId: 'bea' }],
      },
    ]);
    tenantPrisma.teamCourse.findMany.mockResolvedValue([
      { teamId: 'team-north', courseVersionId: 'version-1', dueAt: null },
    ]);
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      { userId: 'ana', courseVersion: { courseId: 'course-1' } },
    ]);
    const moduleRef = await Test.createTestingModule({
      providers: [AssignableTeamsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(AssignableTeamsService);
  });

  it('arma el diccionario por curso con los equipos asignables', async () => {
    await expect(service.listByCourse()).resolves.toEqual({
      'course-1': [
        {
          teamId: 'team-north',
          name: 'Cuadrilla Norte',
          pendingMembersCount: 1,
          hasCourse: true,
          dueAt: null,
        },
      ],
    });
  });

  it('busca solo los cursos con versión publicada', async () => {
    await service.listByCourse();

    expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { versions: { some: { status: 'published' } } } }),
    );
  });

  it('considera solo a los colaboradores activos que siguen en cada equipo', async () => {
    await service.listByCourse();

    expect(tenantPrisma.team.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { members: { some: activeCollaborator } },
        select: expect.objectContaining({
          members: { where: activeCollaborator, select: { userId: true } },
        }),
      }),
    );
  });

  it('busca los cursos de equipo y las asignaciones de esos cursos y miembros', async () => {
    await service.listByCourse();

    expect(tenantPrisma.teamCourse.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseVersionId: { in: ['version-1'] } } }),
    );
    expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: { in: ['ana', 'bea'] },
          courseVersion: { courseId: { in: ['course-1'] } },
        },
      }),
    );
  });
});
