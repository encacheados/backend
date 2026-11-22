import {
  ConflictException,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { StorageService } from '../storage/storage.service';
import { MAX_DOCUMENT_BYTES } from './upload-rules';
import { ResourcesService } from './resources.service';

describe('ResourcesService', () => {
  let service: ResourcesService;
  const tx = {
    resource: { deleteMany: jest.fn(), update: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = {
    module: { findFirst: jest.fn() },
    resource: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const storage = {
    getUploadUrl: jest.fn(),
    getMetadata: jest.fn(),
    getDownloadUrl: jest.fn(),
    delete: jest.fn(),
  };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const userId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const moduleId = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
  const target = { workspaceId, courseId, moduleId };
  const dto = { fileName: 'Política.pdf', mimeType: 'application/pdf', sizeBytes: 2048 };
  const upload = {
    url: 'https://storage.test/subida',
    method: 'PUT' as const,
    headers: { 'Content-Type': 'application/pdf' },
    expiresAt: new Date('2026-11-01T12:15:00Z'),
  };
  const draftModule = { id: moduleId, courseVersion: { status: 'draft' } };

  const file = (id: string, originalName = 'Política.pdf') => ({
    id,
    originalName,
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    storagePath: `workspaces/${workspaceId}/resources/${id}`,
  });
  const pending = file('2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f');
  const previous = file('3d4e5f6a-7b8c-4d9e-0f1a-2b3c4d5e6f7a', 'Anterior.pdf');
  const md5 = Buffer.from([1, 2, 3, 4]);

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    tenantPrisma.module.findFirst.mockResolvedValue(draftModule);
    tenantPrisma.resource.findMany.mockResolvedValue([]);
    storage.getUploadUrl.mockResolvedValue(upload);
    storage.getDownloadUrl.mockImplementation(
      async (key: string, _fileName: string, disposition?: string) => ({
        url: `https://storage.test/${key}${disposition === 'inline' ? '?inline' : ''}`,
        expiresAt: new Date(),
      }),
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        ResourcesService,
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();
    service = moduleRef.get(ResourcesService);
  });

  describe('requestUpload', () => {
    it('crea el archivo en pending con una key del workspace y devuelve la URL de subida', async () => {
      await expect(
        service.requestUpload(target, userId,dto),
      ).resolves.toEqual({ upload });

      const { data } = tenantPrisma.resource.create.mock.calls[0][0];
      expect(data).toEqual({
        id: expect.any(String),
        moduleId,
        storagePath: `workspaces/${workspaceId}/resources/${data.id}`,
        originalName: 'Política.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        uploadedBy: userId,
        status: 'pending',
      });
      expect(storage.getUploadUrl).toHaveBeenCalledWith(data.storagePath, 'application/pdf');
    });

    it('busca el módulo dentro del curso y del workspace', async () => {
      await service.requestUpload(target, userId,dto);

      expect(tenantPrisma.module.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: moduleId, courseVersion: { courseId, course: { workspaceId } } },
        }),
      );
    });

    it('normaliza el nombre del archivo', async () => {
      await service.requestUpload(target, userId,{
        ...dto,
        fileName: 'C:\\fakepath\\Política.pdf',
      });

      expect(tenantPrisma.resource.create.mock.calls[0][0].data.originalName).toBe('Política.pdf');
    });

    it('responde 404 si el módulo no es del curso o del workspace', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(null);

      await expect(
        service.requestUpload(target, userId,dto),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tenantPrisma.resource.create).not.toHaveBeenCalled();
    });

    it('responde 409 si la versión del curso no está en borrador', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue({
        id: moduleId,
        courseVersion: { status: 'published' },
      });

      await expect(
        service.requestUpload(target, userId,dto),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tenantPrisma.resource.create).not.toHaveBeenCalled();
    });

    it.each([
      [{ ...dto, fileName: 'programa.exe', mimeType: 'application/x-msdownload' }, UnprocessableEntityException],
      [{ ...dto, sizeBytes: MAX_DOCUMENT_BYTES + 1 }, PayloadTooLargeException],
    ])('rechaza un archivo no permitido sin consultar la base', async (declared, exception) => {
      await expect(
        service.requestUpload(target, userId,declared),
      ).rejects.toBeInstanceOf(exception);
      expect(tenantPrisma.module.findFirst).not.toHaveBeenCalled();
      expect(tenantPrisma.resource.create).not.toHaveBeenCalled();
    });

    describe('limpieza de subidas vencidas', () => {
      afterEach(() => {
        jest.useRealTimers();
      });

      it('busca solo las pendientes del módulo creadas hace más de 15 minutos', async () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-11-01T12:00:00Z'));

        await service.requestUpload(target, userId,dto);

        expect(tenantPrisma.resource.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              moduleId,
              status: 'pending',
              createdAt: { lt: new Date('2026-11-01T11:45:00Z') },
            },
          }),
        );
      });

      it('borra las filas y los objetos vencidos antes de crear la nueva subida', async () => {
        tenantPrisma.resource.findMany.mockResolvedValue([pending, previous]);

        await service.requestUpload(target, userId,dto);

        expect(tenantPrisma.resource.deleteMany).toHaveBeenCalledWith({
          where: { id: { in: [pending.id, previous.id] } },
        });
        expect(storage.delete).toHaveBeenCalledWith(pending.storagePath);
        expect(storage.delete).toHaveBeenCalledWith(previous.storagePath);
        expect(tenantPrisma.resource.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
          tenantPrisma.resource.create.mock.invocationCallOrder[0],
        );
      });

      it('no borra nada si no hay subidas vencidas', async () => {
        await service.requestUpload(target, userId,dto);

        expect(tenantPrisma.resource.deleteMany).not.toHaveBeenCalled();
        expect(storage.delete).not.toHaveBeenCalled();
      });

      it('no limpia si el módulo no se puede editar', async () => {
        tenantPrisma.module.findFirst.mockResolvedValue({
          id: moduleId,
          courseVersion: { status: 'published' },
        });

        await expect(
          service.requestUpload(target, userId,dto),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(tenantPrisma.resource.findMany).not.toHaveBeenCalled();
      });
    });
  });

  describe('confirmUpload', () => {
    const confirm = () => service.confirmUpload(target, userId);

    it('pasa el archivo a ready con su md5, reemplaza el anterior y registra la auditoría', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(pending);
      tenantPrisma.resource.findMany.mockResolvedValue([previous]);
      storage.getMetadata.mockResolvedValue({ size: 2048, contentType: 'application/pdf', md5 });

      await expect(confirm()).resolves.toEqual({
        name: 'Política.pdf',
        mimeType: 'application/pdf',
        size: 2048,
        url: `https://storage.test/${pending.storagePath}`,
        previewUrl: `https://storage.test/${pending.storagePath}?inline`,
      });

      expect(tenantPrisma.resource.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { moduleId, status: 'pending' },
          orderBy: { createdAt: 'desc' },
        }),
      );
      expect(tenantPrisma.resource.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { moduleId, id: { not: pending.id } } }),
      );
      expect(tx.resource.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [previous.id] } } });
      expect(tx.resource.update).toHaveBeenCalledWith({
        where: { id: pending.id },
        data: { status: 'ready', contentHash: new Uint8Array(md5) },
      });
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: userId,
          entityType: 'module',
          entityId: moduleId,
          description: 'Archivo "Política.pdf" subido al módulo',
        },
      });
      expect(storage.delete).toHaveBeenCalledTimes(1);
      expect(storage.delete).toHaveBeenCalledWith(previous.storagePath);
    });

    it('guarda contentHash vacío si el storage no entrega md5', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(pending);
      tenantPrisma.resource.findMany.mockResolvedValue([]);
      storage.getMetadata.mockResolvedValue({ size: 2048 });

      await confirm();

      expect(tx.resource.update.mock.calls[0][0].data.contentHash).toBeNull();
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('devuelve el archivo actual sin escribir si ya estaba confirmado', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(previous);

      await expect(confirm()).resolves.toMatchObject({ name: 'Anterior.pdf' });
      expect(storage.getMetadata).not.toHaveBeenCalled();
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 409 si no hay subida pendiente ni archivo', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(null);

      await expect(confirm()).rejects.toThrow(
        new ConflictException('No hay una subida pendiente para este módulo'),
      );
    });

    it('responde 409 si el archivo todavía no llega al storage', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(pending);
      storage.getMetadata.mockResolvedValue(null);

      await expect(confirm()).rejects.toThrow(
        new ConflictException('El archivo todavía no se ha subido'),
      );
      expect(tenantPrisma.resource.deleteMany).not.toHaveBeenCalled();
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 422 y borra la fila y el objeto si el archivo no calza con lo declarado', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(pending);
      storage.getMetadata.mockResolvedValue({ size: 9999, contentType: 'application/pdf' });

      await expect(confirm()).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(tenantPrisma.resource.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: [pending.id] } },
      });
      expect(storage.delete).toHaveBeenCalledWith(pending.storagePath);
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 404 si el módulo no es del curso o del workspace', async () => {
      tenantPrisma.module.findFirst.mockResolvedValue(null);

      await expect(confirm()).rejects.toBeInstanceOf(NotFoundException);
      expect(tenantPrisma.resource.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('getModuleFile', () => {
    it('devuelve el archivo listo del módulo con su URL de descarga', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(previous);

      await expect(service.getModuleFile(moduleId)).resolves.toEqual({
        name: 'Anterior.pdf',
        mimeType: 'application/pdf',
        size: 2048,
        url: `https://storage.test/${previous.storagePath}`,
        previewUrl: `https://storage.test/${previous.storagePath}?inline`,
      });
      expect(tenantPrisma.resource.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { moduleId, status: 'ready' } }),
      );
      expect(storage.getDownloadUrl).toHaveBeenCalledWith(previous.storagePath, 'Anterior.pdf');
      expect(storage.getDownloadUrl).toHaveBeenCalledWith(
        previous.storagePath,
        'Anterior.pdf',
        'inline',
      );
    });

    it('no da vista previa a un archivo de Office y firma una sola URL', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue({
        ...previous,
        originalName: 'Informe.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

      await expect(service.getModuleFile(moduleId)).resolves.toMatchObject({
        url: `https://storage.test/${previous.storagePath}`,
        previewUrl: null,
      });
      expect(storage.getDownloadUrl).toHaveBeenCalledTimes(1);
    });

    it('devuelve null si el módulo no tiene archivo listo', async () => {
      tenantPrisma.resource.findFirst.mockResolvedValue(null);

      await expect(service.getModuleFile(moduleId)).resolves.toBeNull();
    });
  });

  describe('deleteByModule', () => {
    it('borra las filas y los objetos de todos los archivos del módulo', async () => {
      tenantPrisma.resource.findMany.mockResolvedValue([pending, previous]);

      await service.deleteByModule(moduleId);

      expect(tenantPrisma.resource.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { moduleId } }),
      );
      expect(tenantPrisma.resource.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: [pending.id, previous.id] } },
      });
      expect(storage.delete).toHaveBeenCalledWith(pending.storagePath);
      expect(storage.delete).toHaveBeenCalledWith(previous.storagePath);
    });
  });
});
