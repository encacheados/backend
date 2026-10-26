import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService', () => {
  let service: AssignmentsService;
  const tenantPrisma = { courseAssignment: { findMany: jest.fn() } };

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
});
