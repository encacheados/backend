import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { MemberAssignmentsService } from '../assignments/member-assignments.service';
import { SKIP_TENANT_KEY } from '../common/tenant/skip-tenant.decorator';
import { CoursesService } from '../courses/courses.service';
import { MeMetricsService } from '../progress/me-metrics.service';
import { UserRole } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import { MeController } from './me.controller';
import { WorkspacesService } from '../workspaces/workspaces.service';

describe('MeController', () => {
  let controller: MeController;
  const service = { listForUser: jest.fn() };
  const assignmentsService = { listForUser: jest.fn() };
  const coursesService = { listForMember: jest.fn() };
  const usersService = { update: jest.fn(), changePassword: jest.fn() };
  const metricsService = { summarizeForUser: jest.fn() };

  const user = {
    id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70',
    name: 'Ana',
    email: 'ana@mail.cl',
    rut: '12345678-5',
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [MeController],
      providers: [
        { provide: WorkspacesService, useValue: service },
        { provide: MemberAssignmentsService, useValue: assignmentsService },
        { provide: CoursesService, useValue: coursesService },
        { provide: UsersService, useValue: usersService },
        { provide: MeMetricsService, useValue: metricsService },
      ],
    }).compile();
    controller = moduleRef.get(MeController);
  });

  it('lista los workspaces del usuario autenticado', async () => {
    const workspaces = [
      {
        id: 'ws-1',
        name: 'Ventas',
        role: 'admin',
        members: 12,
        companyName: 'Constructora Andes',
        createdAt: '2026-10-01',
      },
    ];
    service.listForUser.mockResolvedValue(workspaces);

    await expect(controller.listWorkspaces(user)).resolves.toEqual(workspaces);
    expect(service.listForUser).toHaveBeenCalledWith(user.id);
  });

  it('no exige X-Workspace-Id para listar los workspaces', () => {
    expect(new Reflector().get(SKIP_TENANT_KEY, MeController.prototype.listWorkspaces)).toBe(true);
  });

  it('lista las asignaciones del usuario autenticado en el workspace activo', async () => {
    const assignments = [{ assignmentId: '1', title: 'Inducción', progressPercentage: 0 }];
    assignmentsService.listForUser.mockResolvedValue(assignments);

    await expect(controller.listAssignments(user)).resolves.toEqual(assignments);
    expect(assignmentsService.listForUser).toHaveBeenCalledWith(user.id);
  });

  it('lista los cursos delegando en el servicio con el usuario y su rol', async () => {
    const courses = { courses: [{ id: 'course-1', title: 'Inducción', status: 'published' }] };
    coursesService.listForMember.mockResolvedValue(courses);

    await expect(controller.listCourses(user, UserRole.instructor)).resolves.toEqual(courses);
    expect(coursesService.listForMember).toHaveBeenCalledWith(user.id, UserRole.instructor);
  });

  it('exige X-Workspace-Id para listar los cursos', () => {
    expect(
      new Reflector().get(SKIP_TENANT_KEY, MeController.prototype.listCourses),
    ).toBeUndefined();
  });

  it('exige X-Workspace-Id para listar las asignaciones', () => {
    const reflector = new Reflector();
    expect(reflector.get(SKIP_TENANT_KEY, MeController)).toBeUndefined();
    expect(reflector.get(SKIP_TENANT_KEY, MeController.prototype.listAssignments)).toBeUndefined();
  });

  it('actualiza los datos del usuario autenticado', async () => {
    const dto = { name: 'Ana María' };
    usersService.update.mockResolvedValue({ ...user, ...dto });

    await expect(controller.updateMe(user, dto)).resolves.toEqual({ ...user, ...dto });
    expect(usersService.update).toHaveBeenCalledWith(user.id, dto);
  });

  it('cambia la contraseña del usuario autenticado', async () => {
    const dto = { currentPassword: 'secreto123', newPassword: 'otra-clave-123' };
    usersService.changePassword.mockResolvedValue(undefined);

    await expect(controller.changePassword(user, dto)).resolves.toBeUndefined();
    expect(usersService.changePassword).toHaveBeenCalledWith(user.id, dto);
  });

  it('no exige X-Workspace-Id para cambiar la contraseña', () => {
    expect(new Reflector().get(SKIP_TENANT_KEY, MeController.prototype.changePassword)).toBe(true);
  });

  it('no exige X-Workspace-Id para editar los datos propios', () => {
    expect(new Reflector().get(SKIP_TENANT_KEY, MeController.prototype.updateMe)).toBe(true);
  });

  it('devuelve las métricas personales del usuario autenticado', async () => {
    const metrics = {
      summary: { assigned: 0, completed: 0, overdueIncomplete: 0, active: 0 },
      courses: [],
    };
    metricsService.summarizeForUser.mockResolvedValue(metrics);

    await expect(controller.getMetrics(user)).resolves.toBe(metrics);
    expect(metricsService.summarizeForUser).toHaveBeenCalledWith(user.id);
  });
});
