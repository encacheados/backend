import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, UserRole } from '../../generated/prisma/client';
import { TENANT_PRISMA } from '../../prisma/tenant-prisma';
import { ResourcesService } from '../../resources/resources.service';
import { CourseAccessService } from '../access/course-access.service';
import { CourseModulesService } from './course-modules.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('CourseModulesService', () => {
  let service: CourseModulesService;
  const tx = {
    module: { aggregate: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = {
    $transaction: jest.fn(),
    module: { findMany: jest.fn(), findFirst: jest.fn() },
  };
  const courseAccess = { resolveReadable: jest.fn(), findDraft: jest.fn() };
  const resources = { getModuleFile: jest.fn(), deleteByModule: jest.fn() };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const moduleId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const draft = { id: 'v-2' };
  const stored = { id: moduleId, title: 'Introducción', position: 1 };
  const file = {
    name: 'intro.pdf',
    mimeType: 'application/pdf',
    size: 1024,
    url: 'https://files/intro',
    previewUrl: 'https://files/intro?inline',
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    courseAccess.findDraft.mockResolvedValue(draft);
    const moduleRef = await Test.createTestingModule({
      providers: [
        CourseModulesService,
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: CourseAccessService, useValue: courseAccess },
        { provide: ResourcesService, useValue: resources },
      ],
    }).compile();
    service = moduleRef.get(CourseModulesService);
  });

  describe('list', () => {
    it('busca los módulos de la versión legible ordenados y con su archivo', async () => {
      courseAccess.resolveReadable.mockResolvedValue({ version: { id: 'v-1' } });
      tenantPrisma.module.findMany.mockResolvedValue([
        stored,
        { id: 'm-2', title: 'Normativa', position: 3 },
      ]);
      resources.getModuleFile.mockResolvedValueOnce(file).mockResolvedValueOnce(null);

      await expect(service.list(courseId, userId, UserRole.collaborator)).resolves.toEqual([
        { id: moduleId, courseId, name: 'Introducción', position: 1, file },
        { id: 'm-2', courseId, name: 'Normativa', position: 3, file: null },
      ]);
      expect(courseAccess.resolveReadable).toHaveBeenCalledWith(
        courseId,
        userId,
        UserRole.collaborator,
      );
      expect(tenantPrisma.module.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { courseVersionId: 'v-1' }, orderBy: { position: 'asc' } }),
      );
      expect(resources.getModuleFile).toHaveBeenCalledWith(moduleId);
      expect(resources.getModuleFile).toHaveBeenCalledWith('m-2');
    });
  });

  describe('create', () => {
    beforeEach(() => {
      tx.module.aggregate.mockResolvedValue({ _max: { position: 4 } });
      tx.module.create.mockResolvedValue({ id: moduleId, title: 'Introducción', position: 5 });
    });

    it('crea el módulo en el borrador después del último y devuelve file null', async () => {
      await expect(
        service.create(workspaceId, userId, courseId, { name: 'Introducción' }),
      ).resolves.toEqual({ id: moduleId, courseId, name: 'Introducción', position: 5, file: null });
      expect(courseAccess.findDraft).toHaveBeenCalledWith(workspaceId, courseId);
      expect(tx.module.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { courseVersionId: draft.id, title: 'Introducción', position: 5 },
        }),
      );
      expect(resources.getModuleFile).not.toHaveBeenCalled();
    });

    it('usa la posición 1 si el borrador no tiene módulos', async () => {
      tx.module.aggregate.mockResolvedValue({ _max: { position: null } });

      await service.create(workspaceId, userId, courseId, { name: 'Introducción' });

      expect(tx.module.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ position: 1 }) }),
      );
    });

    it('registra el evento del módulo', async () => {
      await service.create(workspaceId, userId, courseId, { name: 'Introducción' });

      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: userId,
          entityType: 'module',
          entityId: moduleId,
          description: 'Módulo "Introducción" creado',
        },
      });
    });

    it('responde 409 si otra creación tomó la misma posición', async () => {
      tx.module.create.mockRejectedValue(prismaError('P2002'));

      await expect(
        service.create(workspaceId, userId, courseId, { name: 'Introducción' }),
      ).rejects.toThrow(new ConflictException('Otro cambio ocurrió al mismo tiempo, reintenta'));
    });

    it('propaga el 409 si el curso no tiene borrador', async () => {
      const error = new ConflictException('El curso ya está publicado y no se puede editar');
      courseAccess.findDraft.mockRejectedValue(error);

      await expect(
        service.create(workspaceId, userId, courseId, { name: 'Introducción' }),
      ).rejects.toBe(error);
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('rename', () => {
    it('renombra el módulo del borrador y lo devuelve con su archivo', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(stored);
      tx.module.update.mockResolvedValue({ ...stored, title: 'Bienvenida' });
      resources.getModuleFile.mockResolvedValue(file);

      await expect(
        service.rename(workspaceId, userId, courseId, moduleId, { name: 'Bienvenida' }),
      ).resolves.toEqual({ id: moduleId, courseId, name: 'Bienvenida', position: 1, file });
      expect(tx.module.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: moduleId }, data: { title: 'Bienvenida' } }),
      );
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          description: 'Módulo "Introducción" renombrado a "Bienvenida"',
        }),
      });
    });

    it('responde 404 si el módulo no es del borrador de ese curso', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(null);

      await expect(
        service.rename(workspaceId, userId, courseId, moduleId, { name: 'Bienvenida' }),
      ).rejects.toThrow(
        new NotFoundException(`No existe un módulo con id ${moduleId} en este curso`),
      );
      expect(tenantPrisma.module.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: moduleId, courseVersionId: draft.id } }),
      );
      expect(tx.module.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('borra el archivo antes que el módulo y registra el evento', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(stored);

      await service.remove(workspaceId, userId, courseId, moduleId);

      expect(resources.deleteByModule).toHaveBeenCalledWith(moduleId);
      expect(tx.module.delete).toHaveBeenCalledWith({ where: { id: moduleId } });
      expect(resources.deleteByModule.mock.invocationCallOrder[0]).toBeLessThan(
        tx.module.delete.mock.invocationCallOrder[0],
      );
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ description: 'Módulo "Introducción" eliminado' }),
      });
    });

    it('responde 404 sin borrar nada si el módulo no existe', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(null);

      await expect(service.remove(workspaceId, userId, courseId, moduleId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(resources.deleteByModule).not.toHaveBeenCalled();
      expect(tx.module.delete).not.toHaveBeenCalled();
    });

    it('no borra el módulo si falla el borrado del archivo', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(stored);
      const error = new Error('storage caído');
      resources.deleteByModule.mockRejectedValue(error);

      await expect(service.remove(workspaceId, userId, courseId, moduleId)).rejects.toBe(error);
      expect(tx.module.delete).not.toHaveBeenCalled();
    });
  });
});
