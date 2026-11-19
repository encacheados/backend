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
    courseAssignment: { findFirst: jest.fn() },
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
        expect(tenantPrisma.courseAssignment.findFirst).not.toHaveBeenCalled();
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
        tenantPrisma.courseAssignment.findFirst.mockResolvedValue({ courseVersionId: 'v-1' });

        const result = await service.resolveReadable(courseId, collaboratorId, UserRole.collaborator);

        expect(result.version).toBe(published);
        expect(result.isEditor).toBe(false);
        expect(tenantPrisma.courseAssignment.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              userId: collaboratorId,
              status: { not: 'expired' },
              courseVersion: {
                courseId,
                teamCourses: {
                  some: { team: { members: { some: { userId: collaboratorId, leftAt: null } } } },
                },
              },
            },
          }),
        );
      });

      it('responde 403 si no tiene una asignación vigente del curso en un equipo activo', async () => {
        mockCourse([published]);
        tenantPrisma.courseAssignment.findFirst.mockResolvedValue(null);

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
      expect(tenantPrisma.courseAssignment.findFirst).not.toHaveBeenCalled();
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
