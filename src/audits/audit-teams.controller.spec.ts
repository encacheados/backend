import { Test } from '@nestjs/testing';
import { AuditCreationService } from './audit-creation.service';
import { AuditTeamsController } from './audit-teams.controller';

describe('AuditTeamsController', () => {
  let controller: AuditTeamsController;
  const service = { listEligibleTeams: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [AuditTeamsController],
      providers: [{ provide: AuditCreationService, useValue: service }],
    }).compile();
    controller = moduleRef.get(AuditTeamsController);
  });

  it('list delega con el curso', async () => {
    const result = { course: { id: 'c', title: 'T', courseVersionId: null }, teams: [] };
    service.listEligibleTeams.mockResolvedValue(result);

    await expect(controller.list('c')).resolves.toBe(result);
    expect(service.listEligibleTeams).toHaveBeenCalledWith('c');
  });
});
