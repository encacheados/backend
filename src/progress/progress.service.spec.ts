import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CourseCompletionService } from './course-completion.service';
import { ProgressService } from './progress.service';

describe('ProgressService', () => {
  let service: ProgressService;
  const tx = {
    moduleProgress: { upsert: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    courseAssignment: { updateMany: jest.fn() },
    module: { count: jest.fn() },
  };
  const courseCompletion = { tryComplete: jest.fn() };
  const tenantPrisma = {
    courseAssignment: { findMany: jest.fn() },
    module: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const moduleId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const currentVersionId = '8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d';
  const oldVersionId = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
  const now = new Date('2026-10-25T12:00:00Z');
  const north = { id: 'team-north', name: 'Cuadrilla Norte' };

  function assignment(id: number, courseVersionId: string, teamDueDates: (Date | null)[]) {
    return {
      id: BigInt(id),
      status: 'pending',
      startedAt: null,
      completedAt: null,
      _count: { moduleProgress: 0, attempts: 0 },
      courseVersion: {
        id: courseVersionId,
        maxAttempts: null,
        course: { id: courseId, title: 'Protección de datos personales' },
        _count: { modules: 2 },
        teamCourses: teamDueDates.map((dueAt) => ({ dueAt, team: north })),
      },
    };
  }

  const active = assignment(1, currentVersionId, [null]);
  const overdue = assignment(1, currentVersionId, [new Date('2026-10-20T12:00:00Z')]);
  const revoked = assignment(2, oldVersionId, []);

  beforeAll(() => {
    jest.useFakeTimers({ now, doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([active]);
    tenantPrisma.module.findFirst.mockResolvedValue({ id: moduleId });
    tenantPrisma.$transaction.mockImplementation((run: (client: typeof tx) => unknown) => run(tx));
    const moduleRef = await Test.createTestingModule({
      providers: [
        ProgressService,
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: CourseCompletionService, useValue: courseCompletion },
      ],
    }).compile();
    service = moduleRef.get(ProgressService);
  });

  describe('openModule', () => {
    it('marca el módulo como iniciado sin cambiar un inicio anterior', async () => {
      await service.openModule(userId, courseId, moduleId);

      expect(tx.moduleProgress.upsert).toHaveBeenCalledWith({
        where: { assignmentId_moduleId: { assignmentId: BigInt(1), moduleId } },
        create: { assignmentId: BigInt(1), moduleId },
        update: {},
      });
    });

    it('pasa la asignación a in_progress solo si estaba pendiente', async () => {
      await service.openModule(userId, courseId, moduleId);

      expect(tx.courseAssignment.updateMany).toHaveBeenCalledWith({
        where: { id: BigInt(1), status: 'pending' },
        data: { status: 'in_progress', startedAt: now },
      });
    });

    it('busca las asignaciones del usuario para ese curso', async () => {
      await service.openModule(userId, courseId, moduleId);

      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId, courseVersion: { courseId } } }),
      );
    });

    it('verifica el módulo en la versión de la asignación que puede ver', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([revoked, active]);

      await service.openModule(userId, courseId, moduleId);

      expect(tenantPrisma.module.findFirst).toHaveBeenCalledWith({
        where: { id: moduleId, courseVersionId: currentVersionId },
        select: { id: true },
      });
    });

    it('permite abrir un curso vencido sin completar', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([overdue]);

      await expect(service.openModule(userId, courseId, moduleId)).resolves.toBeUndefined();
      expect(tx.moduleProgress.upsert).toHaveBeenCalled();
    });

    it('responde 403 si el usuario no tiene el curso asignado', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

      await expect(service.openModule(userId, courseId, moduleId)).rejects.toThrow(
        new ForbiddenException('No tienes acceso a este curso'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 403 si la asignación está revocada', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([revoked]);

      await expect(service.openModule(userId, courseId, moduleId)).rejects.toThrow(
        new ForbiddenException('Ya no tienes acceso a este curso'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 404 si el módulo no es de la versión asignada', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(null);

      await expect(service.openModule(userId, courseId, moduleId)).rejects.toThrow(
        NotFoundException,
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('completeModule', () => {
    beforeEach(() => {
      tx.moduleProgress.count.mockResolvedValue(1);
      tx.module.count.mockResolvedValue(2);
      courseCompletion.tryComplete.mockResolvedValue(false);
    });

    it('crea el progreso si no existía y marca completedAt solo si estaba vacío', async () => {
      await service.completeModule(userId, courseId, moduleId);

      expect(tx.moduleProgress.upsert).toHaveBeenCalledWith({
        where: { assignmentId_moduleId: { assignmentId: BigInt(1), moduleId } },
        create: { assignmentId: BigInt(1), moduleId },
        update: {},
      });
      expect(tx.moduleProgress.updateMany).toHaveBeenCalledWith({
        where: { assignmentId: BigInt(1), moduleId, completedAt: null },
        data: { completedAt: now },
      });
    });

    it('pasa la asignación a in_progress si estaba pendiente', async () => {
      await service.completeModule(userId, courseId, moduleId);

      expect(tx.courseAssignment.updateMany).toHaveBeenCalledWith({
        where: { id: BigInt(1), status: 'pending' },
        data: { status: 'in_progress', startedAt: now },
      });
    });

    it('intenta completar el curso dentro de la misma transacción', async () => {
      await service.completeModule(userId, courseId, moduleId);

      expect(courseCompletion.tryComplete).toHaveBeenCalledWith(tx, BigInt(1));
    });

    it('responde el avance de la versión asignada y si el curso quedó completado', async () => {
      courseCompletion.tryComplete.mockResolvedValue(true);
      tx.moduleProgress.count.mockResolvedValue(2);

      await expect(service.completeModule(userId, courseId, moduleId)).resolves.toEqual({
        progressPercentage: 100,
        courseCompleted: true,
      });
      expect(tx.moduleProgress.count).toHaveBeenCalledWith({
        where: { assignmentId: BigInt(1), completedAt: { not: null } },
      });
      expect(tx.module.count).toHaveBeenCalledWith({ where: { courseVersionId: currentVersionId } });
    });

    it('responde 403 si el curso venció sin completarse', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([overdue]);

      await expect(service.completeModule(userId, courseId, moduleId)).rejects.toThrow(
        new ForbiddenException('El plazo del curso venció; solo puedes revisar el material'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 403 si la asignación está revocada', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([revoked]);

      await expect(service.completeModule(userId, courseId, moduleId)).rejects.toThrow(
        new ForbiddenException('Ya no tienes acceso a este curso'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 404 si el módulo no es de la versión asignada', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(null);

      await expect(service.completeModule(userId, courseId, moduleId)).rejects.toThrow(
        NotFoundException,
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
