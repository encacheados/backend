import { Test } from '@nestjs/testing';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

describe('CertificatesController', () => {
  let controller: CertificatesController;
  const service = { listForUser: jest.fn() };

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
});
