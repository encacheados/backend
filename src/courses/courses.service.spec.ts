import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CoursesService } from './courses.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('CoursesService', () => {
  let service: CoursesService;
  const tx = {
    course: { create: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = { $transaction: jest.fn() };

  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const dto = { title: 'Inducción de seguridad' };
  const course = { id: courseId, title: dto.title, workspaceId };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    tx.course.create.mockResolvedValue(course);
    const moduleRef = await Test.createTestingModule({
      providers: [CoursesService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(CoursesService);
  });

  describe('create', () => {
    it('crea el curso en el workspace y devuelve solo su título', async () => {
      await expect(service.create(workspaceId, adminId, dto)).resolves.toEqual({
        title: dto.title,
      });
      expect(tx.course.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { title: dto.title, workspaceId } }),
      );
    });

    it('registra un evento de auditoría con el administrador como autor', async () => {
      await service.create(workspaceId, adminId, dto);
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workspaceId,
          authorUserId: adminId,
          entityType: 'course',
          entityId: courseId,
        }),
      });
    });

    it('responde 409 si ya existe un curso con ese título en el workspace', async () => {
      tx.course.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(workspaceId, adminId, dto)).rejects.toThrow(
        new ConflictException('Ya existe un curso con ese título en el workspace'),
      );
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('propaga los demás errores de Prisma sin traducirlos', async () => {
      const error = prismaError('P2003');
      tx.auditEvent.create.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
    });

    it('propaga los errores que no vienen de Prisma', async () => {
      const error = new Error('conexión perdida');
      tenantPrisma.$transaction.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
    });
  });
});
