import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { MemberAssignmentsService } from './member-assignments.service';

describe('MemberAssignmentsService', () => {
  let service: MemberAssignmentsService;
  const tenantPrisma = { courseAssignment: { findMany: jest.fn() } };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const courseVersionId = '8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d';
  const startedAt = new Date('2026-10-20T12:00:00Z');
  const dueAt = new Date('2026-10-31T02:59:00Z');
  const north = { id: 'team-north', name: 'Cuadrilla Norte' };

  function assignment(
    completedModules: number,
    totalModules: number,
    teamDueDates: (Date | null)[] = [dueAt],
  ) {
    return {
      id: BigInt(1),
      status: 'in_progress',
      startedAt,
      _count: { moduleProgress: completedModules },
      courseVersion: {
        id: courseVersionId,
        course: { id: courseId, title: 'Protección de datos personales' },
        _count: { modules: totalModules },
        teamCourses: teamDueDates.map((date) => ({ dueAt: date, team: north })),
      },
    };
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      providers: [MemberAssignmentsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(MemberAssignmentsService);
  });

  it('devuelve las asignaciones del usuario con el curso y la versión aplanados', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(1, 2)]);

    await expect(service.listForUser(userId)).resolves.toEqual([
      {
        assignmentId: '1',
        courseId,
        courseVersionId,
        title: 'Protección de datos personales',
        status: 'in_progress',
        startedAt,
        dueAt,
        progressPercentage: 50,
      },
    ]);
  });

  it('busca solo las asignaciones de cursos de sus equipos activos', async () => {
    await service.listForUser(userId);

    expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId,
          courseVersion: {
            teamCourses: { some: { team: { members: { some: { userId, leftAt: null } } } } },
          },
        },
      }),
    );
  });

  it('usa el plazo efectivo: el más lejano entre sus equipos', async () => {
    const farther = new Date('2026-11-15T12:00:00Z');
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      assignment(0, 2, [dueAt, farther]),
    ]);

    await expect(service.listForUser(userId)).resolves.toMatchObject([{ dueAt: farther }]);
  });

  it('queda sin plazo si alguno de sus equipos no tiene plazo', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(0, 2, [dueAt, null])]);

    await expect(service.listForUser(userId)).resolves.toMatchObject([{ dueAt: null }]);
  });

  it('ordena por plazo efectivo y deja al final las sin plazo', async () => {
    const later = new Date('2026-12-01T12:00:00Z');
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      { ...assignment(0, 2, [null]), id: BigInt(1) },
      { ...assignment(0, 2, [later]), id: BigInt(2) },
      { ...assignment(0, 2, [dueAt]), id: BigInt(3) },
    ]);

    const result = await service.listForUser(userId);

    expect(result.map(({ assignmentId }) => assignmentId)).toEqual(['3', '2', '1']);
  });

  it('cuenta solo los módulos completados para el avance', async () => {
    await service.listForUser(userId);

    const { select } = tenantPrisma.courseAssignment.findMany.mock.calls[0][0];
    expect(select._count).toEqual({
      select: { moduleProgress: { where: { completedAt: { not: null } } } },
    });
  });

  it('serializa el id de la asignación como string', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      { ...assignment(0, 1), id: BigInt('9007199254740993') },
    ]);

    const [result] = await service.listForUser(userId);
    expect(result.assignmentId).toBe('9007199254740993');
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('no expone los datos internos de la consulta en la respuesta', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(1, 2)]);

    const [result] = await service.listForUser(userId);
    expect(result).not.toHaveProperty('_count');
    expect(result).not.toHaveProperty('courseVersion');
    expect(result).not.toHaveProperty('id');
  });

  it('devuelve una lista vacía si el usuario no tiene asignaciones', async () => {
    await expect(service.listForUser(userId)).resolves.toEqual([]);
  });
});
