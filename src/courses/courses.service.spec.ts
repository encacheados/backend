import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, UserRole } from '../generated/prisma/client';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CoursesService } from './courses.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('CoursesService', () => {
  let service: CoursesService;
  const tx = {
    course: { create: jest.fn() },
    courseVersion: { create: jest.fn() },
    auditEvent: { createMany: jest.fn() },
  };
  const tenantPrisma = { $transaction: jest.fn(), course: { findMany: jest.fn() } };

  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const dto = { title: 'Inducción de seguridad', passingScore: 70 };
  const course = { id: courseId, title: dto.title, workspaceId };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    tx.course.create.mockResolvedValue(course);
    tx.courseVersion.create.mockResolvedValue({ versionNumber: 1 });
    const moduleRef = await Test.createTestingModule({
      providers: [CoursesService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(CoursesService);
  });

  describe('listForMember', () => {
    const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';

    it('filtra por instructor a quien tiene ese rol', async () => {
      tenantPrisma.course.findMany.mockResolvedValue([]);

      await service.listForMember(userId, UserRole.instructor);

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { instructorId: userId } }),
      );
    });

    it('filtra por asignaciones no expiradas a quien es colaborador', async () => {
      tenantPrisma.course.findMany.mockResolvedValue([]);

      await service.listForMember(userId, UserRole.collaborator);

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            versions: {
              some: { assignments: { some: { userId, status: { not: 'expired' } } } },
            },
          },
        }),
      );
    });

    it('rechaza a un administrador sin consultar los cursos', async () => {
      await expect(service.listForMember(userId, UserRole.admin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(tenantPrisma.course.findMany).not.toHaveBeenCalled();
    });

    it('ordena por título y entrega el estado efectivo sin exponer las versiones', async () => {
      tenantPrisma.course.findMany.mockResolvedValue([
        {
          id: courseId,
          title: dto.title,
          versions: [{ status: 'retired' }, { status: 'published' }],
        },
      ]);

      await expect(service.listForMember(userId, UserRole.instructor)).resolves.toEqual({
        courses: [{ id: courseId, title: dto.title, status: 'published' }],
      });
      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { title: 'asc' } }),
      );
    });
  });

  describe('create', () => {
    it('crea el curso en el workspace y devuelve su id y título', async () => {
      await expect(service.create(workspaceId, adminId, dto)).resolves.toEqual({
        id: courseId,
        title: dto.title,
      });
      expect(tx.course.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { title: dto.title, workspaceId } }),
      );
    });

    it('no expone el workspace del curso en la respuesta', async () => {
      const response = await service.create(workspaceId, adminId, dto);

      expect(response).not.toHaveProperty('workspaceId');
    });

    it('crea una versión vacía en borrador con el puntaje de aprobación', async () => {
      await service.create(workspaceId, adminId, dto);

      expect(tx.courseVersion.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { courseId, status: 'draft', passingScore: 70, maxAttempts: undefined },
        }),
      );
    });

    it('guarda el máximo de intentos si viene en el dto', async () => {
      await service.create(workspaceId, adminId, { ...dto, maxAttempts: 3 });

      expect(tx.courseVersion.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ passingScore: 70, maxAttempts: 3 }),
        }),
      );
    });

    it('no expone los datos de la versión en la respuesta', async () => {
      const response = await service.create(workspaceId, adminId, { ...dto, maxAttempts: 3 });

      expect(response).toEqual({ id: courseId, title: dto.title });
    });

    it('registra los eventos de creación del curso y de la versión con el administrador como autor', async () => {
      await service.create(workspaceId, adminId, dto);

      const audit = {
        workspaceId,
        authorUserId: adminId,
        entityType: 'course',
        entityId: courseId,
      };
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [
          { ...audit, description: `Curso "${dto.title}" creado` },
          { ...audit, description: `Versión 1 del curso "${dto.title}" creada en borrador` },
        ],
      });
    });

    it('responde 409 si ya existe un curso con ese título en el workspace', async () => {
      tx.course.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(workspaceId, adminId, dto)).rejects.toThrow(
        new ConflictException('Ya existe un curso con ese título en el workspace'),
      );
      expect(tx.courseVersion.create).not.toHaveBeenCalled();
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('no registra auditoría si falla la creación de la versión', async () => {
      const error = prismaError('P2003');
      tx.courseVersion.create.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('propaga los demás errores de Prisma sin traducirlos', async () => {
      const error = prismaError('P2003');
      tx.auditEvent.createMany.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
    });

    it('propaga los errores que no vienen de Prisma', async () => {
      const error = new Error('conexión perdida');
      tenantPrisma.$transaction.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
    });
  });
});
