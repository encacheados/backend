import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AssignableTeamsService } from './assignable-teams.service';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsController', () => {
  let controller: AssignmentsController;
  const service = { assignToTeam: jest.fn() };
  const assignableTeams = { listByCourse: jest.fn() };

  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const admin = { id: adminId, name: 'Admin', email: 'admin@trace.cl', rut: '11111111-1' };
  const dto = {
    courseId: '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b',
    teamId: '2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d',
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [AssignmentsController],
      providers: [
        { provide: AssignmentsService, useValue: service },
        { provide: AssignableTeamsService, useValue: assignableTeams },
      ],
    })
      .overrideGuard(WorkspaceAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(AssignmentsController);
  });

  it('asigna delegando en el servicio con el administrador como autor', async () => {
    const response = {
      ...dto,
      dueAt: null,
      createdAssignmentsCount: 2,
      skippedAssignmentsCount: 1,
    };
    service.assignToTeam.mockResolvedValue(response);

    await expect(controller.create(workspaceId, admin, dto)).resolves.toEqual(response);
    expect(service.assignToTeam).toHaveBeenCalledWith(workspaceId, adminId, dto);
  });

  it('propaga los errores del servicio', async () => {
    const error = new Error('fallo al asignar');
    service.assignToTeam.mockRejectedValue(error);

    await expect(controller.create(workspaceId, admin, dto)).rejects.toBe(error);
  });

  it('exige ser administrador', () => {
    expect(new Reflector().get('__guards__', AssignmentsController.prototype.create)).toEqual([
      WorkspaceAdminGuard,
    ]);
  });

  it('lista los equipos asignables delegando en el servicio', async () => {
    const byCourse = { [dto.courseId]: [] };
    assignableTeams.listByCourse.mockResolvedValue(byCourse);

    await expect(controller.listAssignableTeams()).resolves.toBe(byCourse);
  });

  it('exige ser administrador para listar los equipos asignables', () => {
    expect(
      new Reflector().get('__guards__', AssignmentsController.prototype.listAssignableTeams),
    ).toEqual([WorkspaceAdminGuard]);
  });
});
