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

  const now = new Date('2026-10-25T12:00:00Z');

  function assignment(
    completedModules: number,
    totalModules: number,
    teamDueDates: (Date | null)[] = [dueAt],
  ) {
    return {
      id: BigInt(1),
      status: 'in_progress',
      startedAt,
      completedAt: null as Date | null,
      _count: { moduleProgress: completedModules, attempts: 0 },
      courseVersion: {
        id: courseVersionId,
        maxAttempts: 3 as number | null,
        course: { id: courseId, title: 'Protección de datos personales' },
        _count: { modules: totalModules },
        teamCourses: teamDueDates.map((date) => ({ dueAt: date, team: north })),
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
        completedAt: null,
        dueAt,
        progressPercentage: 50,
        accessState: 'active',
        canViewMaterials: true,
        canTakeEvaluation: true,
        completedOnTime: false,
      },
    ]);
  });

  it('busca todas las asignaciones del usuario, también las de equipos que dejó', async () => {
    await service.listForUser(userId);

    const { where, select } = tenantPrisma.courseAssignment.findMany.mock.calls[0][0];
    expect(where).toEqual({ userId });
    expect(select.courseVersion.select.teamCourses.where).toEqual({
      team: { members: { some: { userId, leftAt: null } } },
    });
  });

  it('deja en solo lectura una asignación vencida sin completar', async () => {
    const pastDue = new Date('2026-10-20T12:00:00Z');
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(1, 2, [pastDue])]);

    await expect(service.listForUser(userId)).resolves.toMatchObject([
      { accessState: 'overdue_read_only', canViewMaterials: true, canTakeEvaluation: false },
    ]);
  });

  it('marca como revocada una asignación sin equipo activo y conserva su avance', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(1, 2, [])]);

    await expect(service.listForUser(userId)).resolves.toMatchObject([
      {
        dueAt: null,
        progressPercentage: 50,
        accessState: 'revoked',
        canViewMaterials: false,
        canTakeEvaluation: false,
      },
    ]);
  });

  it('informa si se completó después del plazo', async () => {
    const completedAt = new Date('2026-11-01T12:00:00Z');
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      { ...assignment(2, 2), status: 'completed', completedAt },
    ]);

    await expect(service.listForUser(userId)).resolves.toMatchObject([
      { completedAt, completedOnTime: false, accessState: 'active', canTakeEvaluation: false },
    ]);
  });

  it('impide rendir la evaluación si se agotaron los intentos', async () => {
    const row = assignment(1, 2);
    row._count.attempts = 3;
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([row]);

    await expect(service.listForUser(userId)).resolves.toMatchObject([
      { accessState: 'active', canTakeEvaluation: false },
    ]);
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

  it('deja las revocadas al final aunque tengan menos plazo', async () => {
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([
      { ...assignment(0, 2, []), id: BigInt(1) },
      { ...assignment(0, 2, [null]), id: BigInt(2) },
      { ...assignment(0, 2, [dueAt]), id: BigInt(3) },
    ]);

    const result = await service.listForUser(userId);

    expect(result.map(({ assignmentId }) => assignmentId)).toEqual(['3', '2', '1']);
  });

  it('cuenta solo los módulos completados para el avance', async () => {
    await service.listForUser(userId);

    const { select } = tenantPrisma.courseAssignment.findMany.mock.calls[0][0];
    expect(select._count.select.moduleProgress).toEqual({
      where: { completedAt: { not: null } },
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
