import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TenantStore, runWithTenantStore } from '../../common/tenant/tenant-context';
import { UserRole } from '../../generated/prisma/client';
import { TENANT_PRISMA } from '../../prisma/tenant-prisma';
import { CourseEditorGuard, NOT_ASSIGNED_INSTRUCTOR } from './course-editor.guard';

describe('CourseEditorGuard', () => {
  let guard: CourseEditorGuard;
  const tenantPrisma = { course: { findUnique: jest.fn() } };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const otherUserId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const instructorStore: TenantStore = { workspaceId: 'ws-1', role: UserRole.instructor };

  function contextFor(params: object = { courseId }): ExecutionContext {
    const request = { params, user: { id: userId } };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  function activate(store: TenantStore, params?: object): Promise<boolean> {
    return runWithTenantStore(store, () => guard.canActivate(contextFor(params)));
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [CourseEditorGuard, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    guard = moduleRef.get(CourseEditorGuard);
  });

  it('deja pasar al instructor asignado al curso', async () => {
    tenantPrisma.course.findUnique.mockResolvedValue({ instructorId: userId });

    await expect(activate(instructorStore)).resolves.toBe(true);
    expect(tenantPrisma.course.findUnique).toHaveBeenCalledWith({
      where: { id: courseId },
      select: { instructorId: true },
    });
  });

  it('responde 403 a un instructor que no está asignado al curso', async () => {
    tenantPrisma.course.findUnique.mockResolvedValue({ instructorId: otherUserId });

    await expect(activate(instructorStore)).rejects.toThrow(
      new ForbiddenException(NOT_ASSIGNED_INSTRUCTOR),
    );
  });

  it('responde 403 si el curso no tiene instructor', async () => {
    tenantPrisma.course.findUnique.mockResolvedValue({ instructorId: null });

    await expect(activate(instructorStore)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([UserRole.admin, UserRole.collaborator])(
    'responde 403 a un %s sin consultar la base',
    async (role) => {
      await expect(activate({ workspaceId: 'ws-1', role })).rejects.toThrow(
        new ForbiddenException(NOT_ASSIGNED_INSTRUCTOR),
      );
      expect(tenantPrisma.course.findUnique).not.toHaveBeenCalled();
    },
  );

  it('responde 403 si TenantGuard no fijó el rol', async () => {
    await expect(activate({})).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('responde 404 si el curso no existe en el workspace', async () => {
    tenantPrisma.course.findUnique.mockResolvedValue(null);

    await expect(activate(instructorStore)).rejects.toThrow(
      new NotFoundException(`No existe un curso con id ${courseId} en este workspace`),
    );
  });

  it.each([{ courseId: 'abc' }, { courseId: [courseId] }, {}])(
    'responde 400 sin consultar la base si courseId no es un UUID (%p)',
    async (params) => {
      await expect(activate(instructorStore, params)).rejects.toThrow(
        new BadRequestException('Validation failed (uuid is expected)'),
      );
      expect(tenantPrisma.course.findUnique).not.toHaveBeenCalled();
    },
  );
});
