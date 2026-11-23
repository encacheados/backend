import { Test } from '@nestjs/testing';
import { AuditCreationService } from './audit-creation.service';
import { AuditsAdminController } from './audits-admin.controller';

describe('AuditsAdminController', () => {
  let controller: AuditsAdminController;
  const service = { create: jest.fn() };
  const user = { id: 'admin-1', name: 'Ana', email: 'ana@trace.cl', rut: '11111111-1' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [AuditsAdminController],
      providers: [{ provide: AuditCreationService, useValue: service }],
    }).compile();
    controller = moduleRef.get(AuditsAdminController);
  });

  it('create delega con el workspace, el admin y el body', async () => {
    const dto = { auditorId: 'a', courseId: 'c', teamIds: ['t'] };
    const result = { id: 'audit-1' };
    service.create.mockResolvedValue(result);

    await expect(controller.create('ws-1', user, dto)).resolves.toBe(result);
    expect(service.create).toHaveBeenCalledWith('ws-1', user.id, dto);
  });
});
