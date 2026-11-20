import { HttpStatus, StreamableFile } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

describe('CertificatesController', () => {
  let controller: CertificatesController;
  const service = { listForUser: jest.fn(), downloadForUser: jest.fn(), downloadManyForUser: jest.fn() };

  const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [CertificatesController],
      providers: [{ provide: CertificatesService, useValue: service }],
    }).compile();
    controller = moduleRef.get(CertificatesController);
  });

  it('list delega con el usuario y la paginación', async () => {
    const result = { certificates: [], total: 0 };
    service.listForUser.mockResolvedValue(result);
    const query = { skip: 0, take: 20 };

    await expect(controller.list(user, query)).resolves.toBe(result);
    expect(service.listForUser).toHaveBeenCalledWith(user.id, query);
  });

  it('download devuelve el PDF como adjunto con su nombre de archivo', async () => {
    const certificateId = '6f1c2a4e-1b2c-4d5e-8f90-123456789abc';
    service.downloadForUser.mockResolvedValue({
      fileName: 'induccion.pdf',
      content: Buffer.from('%PDF-1.3'),
    });

    const file = await controller.download(user, certificateId);

    expect(service.downloadForUser).toHaveBeenCalledWith(user.id, certificateId);
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.options).toMatchObject({
      type: 'application/pdf',
      disposition: "attachment; filename*=UTF-8''induccion.pdf",
    });
  });

  it('downloadMany devuelve un ZIP como adjunto', async () => {
    const certificateIds = ['6f1c2a4e-1b2c-4d5e-8f90-123456789abc'];
    service.downloadManyForUser.mockResolvedValue([
      { fileName: 'induccion.pdf', content: Buffer.from('%PDF-1.3') },
    ]);

    const file = await controller.downloadMany(user, { certificateIds });

    expect(service.downloadManyForUser).toHaveBeenCalledWith(user.id, certificateIds);
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.options).toMatchObject({
      type: 'application/zip',
      disposition: "attachment; filename*=UTF-8''certificados.zip",
    });
  });

  it('downloadMany responde 200', () => {
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, CertificatesController.prototype.downloadMany)).toBe(
      HttpStatus.OK,
    );
  });
});
