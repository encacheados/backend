import { Test } from '@nestjs/testing';
import { AuditsController } from './audits.controller';
import { AuditsService } from './audits.service';

describe('AuditsController', () => {
  let controller: AuditsController;
  const service = { listForAuditor: jest.fn(), findForAuditor: jest.fn() };

  const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Pedro', email: 'pedro@trace.cl', rut: '22222222-2' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [AuditsController],
      providers: [{ provide: AuditsService, useValue: service }],
    }).compile();
    controller = moduleRef.get(AuditsController);
  });

  it('list delega con el usuario y la paginación', async () => {
    const result = { audits: [], total: 0 };
    service.listForAuditor.mockResolvedValue(result);
    const query = { skip: 0, take: 20 };

    await expect(controller.list(user, query)).resolves.toBe(result);
    expect(service.listForAuditor).toHaveBeenCalledWith(user.id, query);
  });

  it('findOne delega con el usuario y la auditoría', async () => {
    const auditId = '6f1c2a4e-1b2c-4d5e-8f90-123456789abc';
    const result = { id: auditId };
    service.findForAuditor.mockResolvedValue(result);

    await expect(controller.findOne(user, auditId)).resolves.toBe(result);
    expect(service.findForAuditor).toHaveBeenCalledWith(user.id, auditId);
  });
});
