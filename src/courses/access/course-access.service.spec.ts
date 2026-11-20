import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, UserRole } from '../../generated/prisma/client';
import { TENANT_PRISMA } from '../../prisma/tenant-prisma';
import { CourseAccessService } from './course-access.service';

describe('CourseAccessService', () => {
  let service: CourseAccessService;
  const tenantPrisma = {
    course: { findUnique: jest.fn() },
    courseVersion: { findFirst: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
  };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const instructorId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const collaboratorId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const updatedAt = new Date('2026-11-01T17:30:00Z');

  const version = (id: string, status: string) => ({
    id,
    status,
    passingScore: new Prisma.Decimal(70),
    maxAttempts: 3,
  });
  const draft = version('v-2', 'draft');
  const published = version('v-1', 'published');

  const team = { id: 'team-north', name: 'Cuadrilla Norte' };
  const assignmentRow = (
    courseVersionId: string,
    teamDueDates: (Date | null)[],
    status = 'in_progress',
  ) => ({
    id: BigInt(1),
    status,
    startedAt: null,
    completedAt: null,
    _count: { attempts: 0, moduleProgress: 0 },
    courseVersion: {
      id: courseVersionId,
      maxAttempts: 3,
      _count: { modules: 2 },
      course: { id: courseId, title: 'Inducción de seguridad' },
      teamCourses: teamDueDates.map((dueAt) => ({ dueAt, team })),
    },
  });
  const pastDue = new Date('2020-01-01T00:00:00Z');

  const mockCourse = (versions: object[]) =>
    tenantPrisma.course.findUnique.mockResolvedValue({
      id: courseId,
      title: 'Inducción de seguridad',
      description: 'Normas básicas',
      updatedAt,
      instructorId,
      instructor: { user: { id: instructorId, name: 'Pedro Fuentes' } },
      versions,
    });

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [CourseAccessService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(CourseAccessService);
  });

  describe('findDraft', () => {
    it('busca el borrador del curso dentro del workspace', async () => {
      tenantPrisma.courseVersion.findFirst.mockResolvedValue(draft);

      await expect(service.findDraft(workspaceId, courseId)).resolves.toBe(draft);
      expect(tenantPrisma.courseVersion.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId, status: 'draft', course: { workspaceId } },
        }),
      );
    });

    it('responde 409 si el curso no tiene borrador', async () => {
      tenantPrisma.courseVersion.findFirst.mockResolvedValue(null);

      await expect(service.findDraft(workspaceId, courseId)).rejects.toThrow(
        new ConflictException('El curso ya está publicado y no se puede editar'),
      );
    });
  });

  describe('resolveReadable', () => {
    it('responde 404 si el curso no existe en el workspace', async () => {
      tenantPrisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.resolveReadable(courseId, instructorId, UserRole.instructor),
      ).rejects.toThrow(
        new NotFoundException(`No existe un curso con id ${courseId} en este workspace`),
      );
    });

    describe('instructor asignado', () => {
      it('lee el borrador y es editor', async () => {
        mockCourse([published, draft]);

        await expect(
          service.resolveReadable(courseId, instructorId, UserRole.instructor),
        ).resolves.toEqual({
          course: {
            id: courseId,
            title: 'Inducción de seguridad',
            description: 'Normas básicas',
            updatedAt,
            status: 'published',
            instructor: { id: instructorId, name: 'Pedro Fuentes' },
          },
          version: draft,
          isEditor: true,
        });
        expect(tenantPrisma.courseAssignment.findMany).not.toHaveBeenCalled();
      });

      it('lee la versión publicada si no hay borrador', async () => {
        mockCourse([published]);

        const result = await service.resolveReadable(courseId, instructorId, UserRole.instructor);

        expect(result.version).toBe(published);
        expect(result.isEditor).toBe(true);
      });

      it('responde 404 si solo hay versiones retiradas', async () => {
        mockCourse([version('v-0', 'retired')]);

        await expect(
          service.resolveReadable(courseId, instructorId, UserRole.instructor),
        ).rejects.toBeInstanceOf(NotFoundException);
      });
    });

    describe('colaborador', () => {
      it('lee la versión de su asignación y no es editor', async () => {
        mockCourse([published, draft]);
        tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignmentRow('v-1', [null])]);

        const result = await service.resolveReadable(courseId, collaboratorId, UserRole.collaborator);

        expect(result.version).toBe(published);
        expect(result.isEditor).toBe(false);
      });

      it('busca sus asignaciones del curso sin filtrar por equipo', async () => {
        mockCourse([published]);
        tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignmentRow('v-1', [null])]);

        await service.resolveReadable(courseId, collaboratorId, UserRole.collaborator);

        const { where, select } = tenantPrisma.courseAssignment.findMany.mock.calls[0][0];
        expect(where).toEqual({ userId: collaboratorId, courseVersion: { courseId } });
        expect(select.courseVersion.select.teamCourses.where).toEqual({
          team: { members: { some: { userId: collaboratorId, leftAt: null } } },
        });
      });

      it('deja leer una asignación vencida sin completar', async () => {
        mockCourse([published]);
        tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignmentRow('v-1', [pastDue])]);

        const result = await service.resolveReadable(courseId, collaboratorId, UserRole.collaborator);

        expect(result.version).toBe(published);
      });

      it('responde 403 de acceso revocado si ya no está en un equipo con el curso', async () => {
        mockCourse([published]);
        tenantPrisma.courseAssignment.findMany.mockResolvedValue([
          assignmentRow('v-1', [], 'completed'),
        ]);

        await expect(
          service.resolveReadable(courseId, collaboratorId, UserRole.collaborator),
        ).rejects.toThrow(new ForbiddenException('Ya no tienes acceso a este curso'));
      });

      it('elige la versión que todavía puede ver si tiene asignaciones en dos versiones', async () => {
        const newer = version('v-3', 'published');
        mockCourse([version('v-1', 'retired'), newer]);
        tenantPrisma.courseAssignment.findMany.mockResolvedValue([
          assignmentRow('v-1', []),
          assignmentRow('v-3', [pastDue]),
        ]);

        const result = await service.resolveReadable(courseId, collaboratorId, UserRole.collaborator);

        expect(result.version).toBe(newer);
      });

      it('responde 403 si nunca tuvo el curso asignado', async () => {
        mockCourse([published]);
        tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

        await expect(
          service.resolveReadable(courseId, collaboratorId, UserRole.collaborator),
        ).rejects.toThrow(new ForbiddenException('No tienes acceso a este curso'));
      });
    });

    it.each([
      ['otro instructor', collaboratorId, UserRole.instructor],
      ['el admin', instructorId, UserRole.admin],
    ])('responde 403 a %s', async (_case, userId, role) => {
      mockCourse([draft]);

      await expect(service.resolveReadable(courseId, userId, role)).rejects.toThrow(
        new ForbiddenException('No tienes acceso a este curso'),
      );
      expect(tenantPrisma.courseAssignment.findMany).not.toHaveBeenCalled();
    });

    it('un curso sin instructor no es legible para un instructor', async () => {
      tenantPrisma.course.findUnique.mockResolvedValue({
        id: courseId,
        title: 'Sin instructor',
        description: null,
        updatedAt,
        instructorId: null,
        instructor: null,
        versions: [draft],
      });

      await expect(
        service.resolveReadable(courseId, instructorId, UserRole.instructor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
