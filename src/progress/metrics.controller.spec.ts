import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CollaboratorMetricsService } from './collaborator-metrics.service';
import { MetricsController } from './metrics.controller';
import { TeamMetricsService } from './team-metrics.service';

describe('MetricsController', () => {
  let controller: MetricsController;
  const collaboratorMetrics = { summarize: jest.fn() };
  const teamMetrics = { summarize: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [MetricsController],
      providers: [
        { provide: CollaboratorMetricsService, useValue: collaboratorMetrics },
        { provide: TeamMetricsService, useValue: teamMetrics },
      ],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(MetricsController);
  });

  it('entrega las métricas del colaborador delegando en el servicio', async () => {
    const metrics = { member: { id: 'user-1' } };
    collaboratorMetrics.summarize.mockResolvedValue(metrics);

    await expect(controller.getCollaborator('user-1')).resolves.toBe(metrics);
    expect(collaboratorMetrics.summarize).toHaveBeenCalledWith('user-1');
  });

  it('entrega las métricas del equipo delegando en el servicio', async () => {
    const metrics = { team: { id: 'team-1' } };
    teamMetrics.summarize.mockResolvedValue(metrics);

    await expect(controller.getTeam('team-1')).resolves.toBe(metrics);
    expect(teamMetrics.summarize).toHaveBeenCalledWith('team-1');
  });
});
