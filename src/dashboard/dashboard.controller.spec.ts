import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { TeamsService } from '../teams/teams.service';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

describe('DashboardController', () => {
  let controller: DashboardController;
  const service = { getSummary: jest.fn(), getDeadlines: jest.fn() };
  const teamsService = { getCompliance: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [
        { provide: DashboardService, useValue: service },
        { provide: TeamsService, useValue: teamsService },
      ],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(DashboardController);
  });

  it('entrega el resumen delegando en el servicio', async () => {
    const summary = {
      activeCourses: 12,
      draftCourses: 3,
      enrolledPeople: 148,
      compliancePercentage: 76,
    };
    service.getSummary.mockResolvedValue(summary);

    await expect(controller.getSummary()).resolves.toEqual(summary);
    expect(service.getSummary).toHaveBeenCalledWith();
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo al calcular el resumen');
    service.getSummary.mockRejectedValue(error);

    await expect(controller.getSummary()).rejects.toBe(error);
  });

  it('entrega el cumplimiento por equipo delegando en el servicio de equipos', async () => {
    const compliance = [
      { teamId: 'team-sales', teamName: 'Ventas', compliancePercentage: 85 },
      { teamId: 'team-admin', teamName: 'Administración', compliancePercentage: null },
    ];
    teamsService.getCompliance.mockResolvedValue(compliance);

    await expect(controller.getTeamCompliance()).resolves.toEqual(compliance);
    expect(teamsService.getCompliance).toHaveBeenCalledWith();
  });

  it('propaga los errores del servicio de equipos', async () => {
    const error = new Error('fallo al calcular el cumplimiento');
    teamsService.getCompliance.mockRejectedValue(error);

    await expect(controller.getTeamCompliance()).rejects.toBe(error);
  });

  it('entrega los plazos delegando en el servicio con la query recibida', async () => {
    const query = { from: '2026-11-01T00:00:00Z', to: '2026-12-01T00:00:00Z' };
    const deadlines = { events: [] };
    service.getDeadlines.mockResolvedValue(deadlines);

    await expect(controller.getDeadlines(query)).resolves.toEqual(deadlines);
    expect(service.getDeadlines).toHaveBeenCalledWith(query);
  });

  it('exige ser administrador en todas las rutas del controlador', () => {
    expect(new Reflector().get('__guards__', DashboardController)).toEqual([WorkspaceAdminGuard]);
  });
});
