import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService', () => {
  let service: AssignmentsService;
  const tx = {
    course: { findUnique: jest.fn() },
    team: { findUnique: jest.fn() },
    teamUser: { findMany: jest.fn() },
    courseAssignment: { findMany: jest.fn(), updateMany: jest.fn(), createMany: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = { $transaction: jest.fn(), courseAssignment: { findMany: jest.fn() } };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const courseVersionId = '8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d';
  const startedAt = new Date('2026-10-20T12:00:00Z');
  const dueAt = new Date('2026-10-31T02:59:00Z');

  function assignment(completedModules: number, totalModules: number) {
    return {
      id: BigInt(1),
      status: 'in_progress',
      startedAt,
      dueAt,
      _count: { moduleProgress: completedModules },
      courseVersion: {
        id: courseVersionId,
        course: { id: courseId, title: 'Protección de datos personales' },
        _count: { modules: totalModules },
      },
    };
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [AssignmentsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(AssignmentsService);
  });

  describe('listForUser', () => {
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

    it('filtra por el usuario y ordena por plazo dejando al final las sin plazo', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

      await service.listForUser(userId);
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId },
          orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }],
        }),
      );
    });

    it('cuenta solo los módulos completados para el avance', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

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

    it('no expone los conteos internos de Prisma en la respuesta', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(1, 2)]);

      const [result] = await service.listForUser(userId);
      expect(result).not.toHaveProperty('_count');
      expect(result).not.toHaveProperty('courseVersion');
      expect(result).not.toHaveProperty('id');
    });

    it('redondea el avance al entero más cercano', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(2, 3)]);

      await expect(service.listForUser(userId)).resolves.toMatchObject([
        { progressPercentage: 67 },
      ]);
    });

    it('devuelve 100 si completó todos los módulos', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(4, 4)]);

      await expect(service.listForUser(userId)).resolves.toMatchObject([
        { progressPercentage: 100 },
      ]);
    });

    it('devuelve 0 de avance si la versión no tiene módulos', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment(0, 0)]);

      await expect(service.listForUser(userId)).resolves.toMatchObject([
        { progressPercentage: 0 },
      ]);
    });

    it('devuelve null en las fechas que no existen', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([
        { ...assignment(0, 2), status: 'pending', startedAt: null, dueAt: null },
      ]);

      await expect(service.listForUser(userId)).resolves.toMatchObject([
        { status: 'pending', startedAt: null, dueAt: null },
      ]);
    });

    it('devuelve una lista vacía si el usuario no tiene asignaciones', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

      await expect(service.listForUser(userId)).resolves.toEqual([]);
    });
  });

  describe('assignToTeam', () => {
    const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
    const teamId = '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d';
    const otherUserId = '4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
    const dto = { courseId, teamId };
    const assign = (body: object = dto) => service.assignToTeam(workspaceId, adminId, body as never);

    const expectNoWrites = () => {
      expect(tx.courseAssignment.updateMany).not.toHaveBeenCalled();
      expect(tx.courseAssignment.createMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    };

    beforeEach(() => {
      tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      );
      tx.course.findUnique.mockResolvedValue({
        title: 'Inducción',
        versions: [{ id: courseVersionId }],
      });
      tx.team.findUnique.mockResolvedValue({ name: 'Ventas' });
      tx.teamUser.findMany.mockResolvedValue([{ userId }, { userId: otherUserId }]);
      tx.courseAssignment.findMany.mockResolvedValue([]);
      tx.courseAssignment.updateMany.mockResolvedValue({ count: 0 });
      tx.courseAssignment.createMany.mockResolvedValue({ count: 2 });
    });

    it('busca solo la versión publicada del curso', async () => {
      await assign();

      expect(tx.course.findUnique).toHaveBeenCalledWith({
        where: { id: courseId },
        select: {
          title: true,
          versions: { where: { status: 'published' }, select: { id: true } },
        },
      });
    });

    it('considera solo a colaboradores activos que siguen en el equipo', async () => {
      await assign();

      expect(tx.teamUser.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            teamId,
            leftAt: null,
            membership: { status: 'active', role: 'collaborator' },
          },
        }),
      );
    });

    it('crea las asignaciones sobre la versión publicada e informa los conteos', async () => {
      await expect(assign()).resolves.toEqual({
        courseId,
        teamId,
        dueAt: null,
        createdAssignmentsCount: 2,
        skippedAssignmentsCount: 0,
      });
      expect(tx.courseAssignment.createMany).toHaveBeenCalledWith({
        data: [userId, otherUserId].map((id) => ({
          workspaceId,
          teamId,
          userId: id,
          courseVersionId,
          assignedBy: adminId,
          dueAt: null,
        })),
        skipDuplicates: true,
      });
    });

    it('omite a quien ya tiene la versión publicada, en cualquier estado', async () => {
      tx.courseAssignment.findMany.mockResolvedValue([{ userId }]);
      tx.courseAssignment.createMany.mockResolvedValue({ count: 1 });

      await expect(assign()).resolves.toMatchObject({
        createdAssignmentsCount: 1,
        skippedAssignmentsCount: 1,
      });
      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: { in: [userId, otherUserId] }, courseVersionId },
        }),
      );
      expect(tx.courseAssignment.createMany.mock.calls[0][0].data).toEqual([
        expect.objectContaining({ userId: otherUserId }),
      ]);
    });

    it('expira solo las asignaciones sin terminar del curso de quienes reciben la nueva', async () => {
      tx.courseAssignment.findMany.mockResolvedValue([{ userId }]);
      tx.courseAssignment.createMany.mockResolvedValue({ count: 1 });

      await assign();

      expect(tx.courseAssignment.updateMany).toHaveBeenCalledWith({
        where: {
          userId: { in: [otherUserId] },
          status: { in: ['pending', 'in_progress'] },
          courseVersion: { courseId },
        },
        data: { status: 'expired' },
      });
    });

    it('cuenta como omitida una asignación creada por otra solicitud simultánea', async () => {
      tx.courseAssignment.createMany.mockResolvedValue({ count: 1 });

      await expect(assign()).resolves.toMatchObject({
        createdAssignmentsCount: 1,
        skippedAssignmentsCount: 1,
      });
    });

    it('convierte el plazo a fecha y lo guarda en cada asignación', async () => {
      const due = new Date(Date.now() + 86_400_000);
      const offsetDue = due.toISOString();

      await expect(assign({ ...dto, dueAt: offsetDue })).resolves.toMatchObject({ dueAt: due });
      expect(tx.courseAssignment.createMany.mock.calls[0][0].data[0].dueAt).toEqual(due);
    });

    it('registra el evento de auditoría sobre el curso', async () => {
      await assign();

      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: adminId,
          entityType: 'course',
          entityId: courseId,
          description: 'Curso "Inducción" asignado a 2 miembros del equipo "Ventas"',
        },
      });
    });

    it('responde sin auditar si todos los miembros ya tienen la versión', async () => {
      tx.courseAssignment.findMany.mockResolvedValue([{ userId }, { userId: otherUserId }]);
      tx.courseAssignment.createMany.mockResolvedValue({ count: 0 });

      await expect(assign()).resolves.toMatchObject({
        createdAssignmentsCount: 0,
        skippedAssignmentsCount: 2,
      });
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('rechaza un plazo pasado sin abrir la transacción', async () => {
      await expect(assign({ ...dto, dueAt: '2020-01-01T00:00:00Z' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 404 si el curso no existe', async () => {
      tx.course.findUnique.mockResolvedValue(null);

      await expect(assign()).rejects.toBeInstanceOf(NotFoundException);
      expectNoWrites();
    });

    it('responde 409 si el curso no tiene versión publicada', async () => {
      tx.course.findUnique.mockResolvedValue({ title: 'Inducción', versions: [] });

      await expect(assign()).rejects.toBeInstanceOf(ConflictException);
      expectNoWrites();
    });

    it('responde 404 si el equipo no existe', async () => {
      tx.team.findUnique.mockResolvedValue(null);

      await expect(assign()).rejects.toBeInstanceOf(NotFoundException);
      expectNoWrites();
    });

    it('responde 400 si el equipo no tiene colaboradores activos', async () => {
      tx.teamUser.findMany.mockResolvedValue([]);

      await expect(assign()).rejects.toBeInstanceOf(BadRequestException);
      expectNoWrites();
    });
  });
});
