import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, UserRole } from '../generated/prisma/client';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CourseAccessService } from './access/course-access.service';
import { buildAuditEligibleTeamCourseWhere } from '../audits/audit-eligibility';
import { effectiveStatusFilter } from './access/course-status';
import { CollaboratorCoursesService } from '../collaborator-courses/collaborator-courses.service';
import { CoursesService } from './courses.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('CoursesService', () => {
  let service: CoursesService;
  const tx = {
    course: { create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
    courseVersion: {
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    user: { findUnique: jest.fn() },
    userWorkspace: { findFirst: jest.fn() },
    auditEvent: { create: jest.fn(), createMany: jest.fn() },
  };
  const courseAccess = { resolveReadable: jest.fn(), findDraft: jest.fn() };
  const collaboratorCourses = { listGroupedByStatus: jest.fn() };
  const tenantPrisma = {
    $transaction: jest.fn(),
    course: { findMany: jest.fn(), count: jest.fn() },
    courseVersion: { findUniqueOrThrow: jest.fn() },
  };

  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const adminId = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const dto = { title: 'Inducción de seguridad', passingScore: 70 };
  const course = { id: courseId, title: dto.title, workspaceId };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    tx.course.create.mockResolvedValue(course);
    tx.courseVersion.create.mockResolvedValue({ versionNumber: 1 });
    const moduleRef = await Test.createTestingModule({
      providers: [
        CoursesService,
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: CourseAccessService, useValue: courseAccess },
        { provide: CollaboratorCoursesService, useValue: collaboratorCourses },
      ],
    }).compile();
    service = moduleRef.get(CoursesService);
  });

  describe('list', () => {
    const page = { skip: 0, take: 20 };

    const mockCourses = (courses: object[], total = courses.length) => {
      tenantPrisma.$transaction.mockResolvedValue([courses, total]);
    };

    it('consulta sin filtros si no vienen en la query', async () => {
      mockCourses([]);

      await service.list(page);

      const where = {};
      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where, orderBy: { title: 'asc' }, ...page }),
      );
      expect(tenantPrisma.course.count).toHaveBeenCalledWith({ where });
    });

    it.each(['draft', 'published', 'retired'] as const)(
      'usa el filtro del estado efectivo %s en la lista y en el total',
      async (status) => {
        mockCourses([]);

        await service.list({ ...page, status });

        const where = effectiveStatusFilter(status);
        expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
          expect.objectContaining({ where }),
        );
        expect(tenantPrisma.course.count).toHaveBeenCalledWith({ where });
      },
    );

    it.each([
      [true, { not: null }],
      [false, null],
    ])('con hasInstructor %s filtra por instructorId', async (hasInstructor, instructorId) => {
      mockCourses([]);

      await service.list({ ...page, hasInstructor });

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { instructorId } }),
      );
    });

    it('combina el estado y hasInstructor', async () => {
      mockCourses([]);

      await service.list({ ...page, status: 'published', hasInstructor: false });

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ...effectiveStatusFilter('published'), instructorId: null },
        }),
      );
    });

    it('con auditEligible combina el estado con los cursos que tienen equipos auditables', async () => {
      mockCourses([]);

      await service.list({ ...page, status: 'published', auditEligible: true });

      const where = {
        ...effectiveStatusFilter('published'),
        AND: [{ versions: { some: { teamCourses: { some: buildAuditEligibleTeamCourseWhere() } } } }],
      };
      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
      expect(tenantPrisma.course.count).toHaveBeenCalledWith({ where });
    });

    it('con auditEligible false no filtra por equipos auditables', async () => {
      mockCourses([]);

      await service.list({ ...page, auditEligible: false });

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    });

    it('aplica la paginación recibida', async () => {
      mockCourses([]);

      await service.list({ skip: 10, take: 5 });

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 5 }),
      );
    });

    it('entrega estado e instructor sin exponer las versiones', async () => {
      mockCourses(
        [
          {
            id: courseId,
            title: dto.title,
            versions: [{ status: 'retired' }, { status: 'draft' }],
            instructor: { status: 'inactive', user: { id: adminId, name: 'Ana' } },
          },
        ],
        7,
      );

      await expect(service.list(page)).resolves.toEqual({
        courses: [
          {
            id: courseId,
            title: dto.title,
            status: 'draft',
            instructor: { id: adminId, name: 'Ana', status: 'inactive' },
          },
        ],
        total: 7,
      });
    });

    it('entrega instructor null si el curso no tiene', async () => {
      mockCourses([
        { id: courseId, title: dto.title, versions: [{ status: 'draft' }], instructor: null },
      ]);

      const { courses } = await service.list(page);

      expect(courses[0].instructor).toBeNull();
    });
  });

  describe('removeInstructor', () => {
    const instructorId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
    const removeInstructor = () => service.removeInstructor(adminId, workspaceId, courseId);

    beforeEach(() => {
      tx.course.findUnique.mockResolvedValue({
        title: dto.title,
        instructorId,
        instructor: { user: { email: 'ana@trace.cl' } },
      });
      tx.course.updateMany.mockResolvedValue({ count: 1 });
    });

    it('deja el curso sin instructor solo si sigue siendo el mismo instructor', async () => {
      await expect(removeInstructor()).resolves.toBeUndefined();
      expect(tx.course.updateMany).toHaveBeenCalledWith({
        where: { id: courseId, instructorId },
        data: { instructorId: null },
      });
    });

    it('registra un evento de auditoría con el admin como autor', async () => {
      await removeInstructor();
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: adminId,
          entityType: 'course',
          entityId: courseId,
          description: `Usuario ana@trace.cl quitado como instructor del curso "${dto.title}"`,
        },
      });
    });

    it('responde 404 sin cambios si el curso no existe', async () => {
      tx.course.findUnique.mockResolvedValue(null);

      await expect(removeInstructor()).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.course.updateMany).not.toHaveBeenCalled();
    });

    it('responde 409 sin cambios si el curso no tiene instructor', async () => {
      tx.course.findUnique.mockResolvedValue({
        title: dto.title,
        instructorId: null,
        instructor: null,
      });

      await expect(removeInstructor()).rejects.toThrow(
        new ConflictException('El curso no tiene instructor'),
      );
      expect(tx.course.updateMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('responde 409 sin auditoría si otra solicitud cambió el instructor', async () => {
      tx.course.updateMany.mockResolvedValue({ count: 0 });

      await expect(removeInstructor()).rejects.toBeInstanceOf(ConflictException);
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('addInstructor', () => {
    const rut = '12345678-5';
    const instructor = {
      id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70',
      name: 'Ana',
      email: 'ana@trace.cl',
    };
    const addInstructor = () => service.addInstructor(adminId, workspaceId, courseId, rut);

    const expectNoChanges = () => {
      expect(tx.course.updateMany).not.toHaveBeenCalled();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    };

    beforeEach(() => {
      tx.course.findUnique.mockResolvedValue({ id: courseId, title: dto.title });
      tx.user.findUnique.mockResolvedValue(instructor);
      tx.userWorkspace.findFirst.mockResolvedValue({ userId: instructor.id });
      tx.course.updateMany.mockResolvedValue({ count: 1 });
    });

    it('devuelve el curso y el instructor sin exponer su correo', async () => {
      await expect(addInstructor()).resolves.toEqual({
        courseId,
        instructor: { id: instructor.id, name: instructor.name },
      });
    });

    it('busca al instructor por el rut recibido', async () => {
      await addInstructor();

      expect(tx.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { rut } }),
      );
    });

    it('exige que sea un instructor activo', async () => {
      await addInstructor();

      expect(tx.userWorkspace.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: instructor.id, role: 'instructor', status: 'active' },
        }),
      );
    });

    it('asigna al instructor solo si el curso sigue sin uno', async () => {
      await addInstructor();

      expect(tx.course.updateMany).toHaveBeenCalledWith({
        where: { id: courseId, instructorId: null },
        data: { instructorId: instructor.id },
      });
    });

    it('registra el evento de auditoría sobre el curso', async () => {
      await addInstructor();

      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: adminId,
          entityType: 'course',
          entityId: courseId,
          description: `Usuario ${instructor.email} asignado como instructor del curso "${dto.title}"`,
        },
      });
    });

    it('responde 404 si el curso no existe', async () => {
      tx.course.findUnique.mockResolvedValue(null);

      await expect(addInstructor()).rejects.toBeInstanceOf(NotFoundException);
      expectNoChanges();
    });

    it('responde 404 si no hay un usuario con ese rut', async () => {
      tx.user.findUnique.mockResolvedValue(null);

      await expect(addInstructor()).rejects.toBeInstanceOf(NotFoundException);
      expectNoChanges();
    });

    it('responde 403 si no es un instructor activo del workspace', async () => {
      tx.userWorkspace.findFirst.mockResolvedValue(null);

      await expect(addInstructor()).rejects.toBeInstanceOf(ForbiddenException);
      expectNoChanges();
    });

    it('responde 409 sin auditar si el curso ya tiene instructor', async () => {
      tx.course.updateMany.mockResolvedValue({ count: 0 });

      await expect(addInstructor()).rejects.toBeInstanceOf(ConflictException);
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('listForMember', () => {
    const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';

    it('filtra por instructor a quien tiene ese rol', async () => {
      tenantPrisma.course.findMany.mockResolvedValue([]);

      await service.listForMember(userId, UserRole.instructor);

      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { instructorId: userId } }),
      );
    });

    it('entrega al colaborador sus cursos agrupados por estado', async () => {
      const groups = { completed: [], inProgress: [], blocked: [] };
      collaboratorCourses.listGroupedByStatus.mockResolvedValue(groups);

      await expect(service.listForMember(userId, UserRole.collaborator)).resolves.toBe(groups);
      expect(collaboratorCourses.listGroupedByStatus).toHaveBeenCalledWith(userId);
      expect(tenantPrisma.course.findMany).not.toHaveBeenCalled();
    });

    it('rechaza a un administrador sin consultar los cursos', async () => {
      await expect(service.listForMember(userId, UserRole.admin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(tenantPrisma.course.findMany).not.toHaveBeenCalled();
    });

    it('ordena por título y entrega el estado efectivo sin exponer las versiones', async () => {
      tenantPrisma.course.findMany.mockResolvedValue([
        {
          id: courseId,
          title: dto.title,
          versions: [{ status: 'retired' }, { status: 'published' }],
        },
      ]);

      await expect(service.listForMember(userId, UserRole.instructor)).resolves.toEqual({
        courses: [{ id: courseId, title: dto.title, status: 'published' }],
      });
      expect(tenantPrisma.course.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { title: 'asc' } }),
      );
    });
  });

  describe('create', () => {
    it('crea el curso en el workspace y devuelve su id y título', async () => {
      await expect(service.create(workspaceId, adminId, dto)).resolves.toEqual({
        id: courseId,
        title: dto.title,
      });
      expect(tx.course.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { title: dto.title, workspaceId } }),
      );
    });

    it('guarda la descripción si viene en el dto', async () => {
      await service.create(workspaceId, adminId, { ...dto, description: 'Normas básicas' });

      expect(tx.course.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { title: dto.title, description: 'Normas básicas', workspaceId },
        }),
      );
    });

    it('no expone el workspace del curso en la respuesta', async () => {
      const response = await service.create(workspaceId, adminId, dto);

      expect(response).not.toHaveProperty('workspaceId');
    });

    it('crea una versión vacía en borrador con el puntaje de aprobación', async () => {
      await service.create(workspaceId, adminId, dto);

      expect(tx.courseVersion.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { courseId, status: 'draft', passingScore: 70, maxAttempts: undefined },
        }),
      );
    });

    it('guarda el máximo de intentos si viene en el dto', async () => {
      await service.create(workspaceId, adminId, { ...dto, maxAttempts: 3 });

      expect(tx.courseVersion.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ passingScore: 70, maxAttempts: 3 }),
        }),
      );
    });

    it('no expone los datos de la versión en la respuesta', async () => {
      const response = await service.create(workspaceId, adminId, { ...dto, maxAttempts: 3 });

      expect(response).toEqual({ id: courseId, title: dto.title });
    });

    it('registra los eventos de creación del curso y de la versión con el administrador como autor', async () => {
      await service.create(workspaceId, adminId, dto);

      const audit = {
        workspaceId,
        authorUserId: adminId,
        entityType: 'course',
        entityId: courseId,
      };
      expect(tx.auditEvent.createMany).toHaveBeenCalledWith({
        data: [
          { ...audit, description: `Curso "${dto.title}" creado` },
          { ...audit, description: `Versión 1 del curso "${dto.title}" creada en borrador` },
        ],
      });
    });

    it('responde 409 si ya existe un curso con ese título en el workspace', async () => {
      tx.course.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(workspaceId, adminId, dto)).rejects.toThrow(
        new ConflictException('Ya existe un curso con ese título en el workspace'),
      );
      expect(tx.courseVersion.create).not.toHaveBeenCalled();
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('no registra auditoría si falla la creación de la versión', async () => {
      const error = prismaError('P2003');
      tx.courseVersion.create.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
      expect(tx.auditEvent.createMany).not.toHaveBeenCalled();
    });

    it('propaga los demás errores de Prisma sin traducirlos', async () => {
      const error = prismaError('P2003');
      tx.auditEvent.createMany.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
    });

    it('propaga los errores que no vienen de Prisma', async () => {
      const error = new Error('conexión perdida');
      tenantPrisma.$transaction.mockRejectedValue(error);

      await expect(service.create(workspaceId, adminId, dto)).rejects.toBe(error);
    });
  });

  describe('edición', () => {
    const instructorId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
    const updatedAt = new Date('2026-11-01T17:30:00Z');
    const draft = { id: 'v-2', status: 'draft', passingScore: new Prisma.Decimal(70), maxAttempts: 3 };
    const instructor = { id: instructorId, name: 'Pedro Fuentes' };
    const readable = (overrides: object = {}) => ({
      course: {
        id: courseId,
        title: 'Inducción de seguridad',
        description: 'Normas básicas',
        updatedAt,
        status: 'draft',
        instructor,
      },
      version: draft,
      isEditor: true,
      ...overrides,
    });
    const completeVersion = {
      modules: [{ title: 'Introducción', resources: [{ id: 'r-1' }] }],
      questions: [{ options: [{ isCorrect: true }, { isCorrect: false }] }],
    };
    const emptyVersion = { modules: [], questions: [] };
    const detail = {
      id: courseId,
      name: 'Inducción de seguridad',
      description: 'Normas básicas',
      updatedAt,
      status: 'draft',
      instructor,
    };

    describe('getCourse', () => {
      it('mapea title a name y agrega readiness para el editor', async () => {
        courseAccess.resolveReadable.mockResolvedValue(readable());
        tenantPrisma.courseVersion.findUniqueOrThrow.mockResolvedValue(emptyVersion);

        await expect(service.getCourse(courseId, instructorId, UserRole.instructor)).resolves.toEqual({
          ...detail,
          readiness: {
            ready: false,
            missing: ['Agrega al menos un módulo', 'Agrega al menos una pregunta'],
          },
        });
        expect(courseAccess.resolveReadable).toHaveBeenCalledWith(
          courseId,
          instructorId,
          UserRole.instructor,
        );
        expect(tenantPrisma.courseVersion.findUniqueOrThrow).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: draft.id } }),
        );
      });

      it('marca listo un borrador completo', async () => {
        courseAccess.resolveReadable.mockResolvedValue(readable());
        tenantPrisma.courseVersion.findUniqueOrThrow.mockResolvedValue(completeVersion);

        const result = await service.getCourse(courseId, instructorId, UserRole.instructor);

        expect(result.readiness).toEqual({ ready: true, missing: [] });
      });

      it('devuelve readiness null si el curso ya no tiene borrador', async () => {
        courseAccess.resolveReadable.mockResolvedValue(
          readable({ version: { ...draft, status: 'published' } }),
        );

        const result = await service.getCourse(courseId, instructorId, UserRole.instructor);

        expect(result.readiness).toBeNull();
        expect(tenantPrisma.courseVersion.findUniqueOrThrow).not.toHaveBeenCalled();
      });

      it('no incluye readiness para un colaborador', async () => {
        courseAccess.resolveReadable.mockResolvedValue(readable({ isEditor: false }));

        const result = await service.getCourse(courseId, adminId, UserRole.collaborator);

        expect(result).toEqual(detail);
        expect(result).not.toHaveProperty('readiness');
        expect(tenantPrisma.courseVersion.findUniqueOrThrow).not.toHaveBeenCalled();
      });

      it('propaga los errores de acceso', async () => {
        const error = new ForbiddenException('No tienes acceso a este curso');
        courseAccess.resolveReadable.mockRejectedValue(error);

        await expect(service.getCourse(courseId, adminId, UserRole.admin)).rejects.toBe(error);
      });
    });

    describe('getEvaluation', () => {
      it('devuelve passingScore como número desde la versión legible', async () => {
        courseAccess.resolveReadable.mockResolvedValue(readable());

        await expect(
          service.getEvaluation(courseId, instructorId, UserRole.instructor),
        ).resolves.toEqual({ courseId, maxAttempts: 3, passingScore: 70 });
      });

      it('devuelve maxAttempts null cuando no hay límite', async () => {
        courseAccess.resolveReadable.mockResolvedValue(
          readable({ version: { ...draft, passingScore: new Prisma.Decimal(62.5), maxAttempts: null } }),
        );

        await expect(
          service.getEvaluation(courseId, adminId, UserRole.collaborator),
        ).resolves.toEqual({ courseId, maxAttempts: null, passingScore: 62.5 });
      });
    });

    describe('updateCourse', () => {
      beforeEach(() => {
        tx.course.update.mockResolvedValue({ title: 'Nuevo nombre' });
        courseAccess.resolveReadable.mockResolvedValue(readable());
        tenantPrisma.courseVersion.findUniqueOrThrow.mockResolvedValue(emptyVersion);
      });

      it('responde 400 si no viene ningún campo', async () => {
        await expect(service.updateCourse(workspaceId, instructorId, courseId, {})).rejects.toThrow(
          new BadRequestException('Envía al menos un campo para actualizar'),
        );
        expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('con solo name actualiza title y no toca la versión', async () => {
        await service.updateCourse(workspaceId, instructorId, courseId, { name: 'Nuevo nombre' });

        expect(courseAccess.findDraft).not.toHaveBeenCalled();
        expect(tx.courseVersion.update).not.toHaveBeenCalled();
        expect(tx.course.update).toHaveBeenCalledWith({
          where: { id: courseId },
          data: { title: 'Nuevo nombre', description: undefined, updatedAt: expect.any(Date) },
          select: { title: true },
        });
      });

      it('actualiza la evaluación en el borrador', async () => {
        courseAccess.findDraft.mockResolvedValue(draft);

        await service.updateCourse(workspaceId, instructorId, courseId, {
          passingScore: 40,
          maxAttempts: null,
        });

        expect(courseAccess.findDraft).toHaveBeenCalledWith(workspaceId, courseId);
        expect(tx.courseVersion.update).toHaveBeenCalledWith({
          where: { id: draft.id },
          data: { passingScore: 40, maxAttempts: null },
        });
      });

      it('responde 409 si cambia la evaluación y no hay borrador', async () => {
        const error = new ConflictException('El curso ya está publicado y no se puede editar');
        courseAccess.findDraft.mockRejectedValue(error);

        await expect(
          service.updateCourse(workspaceId, instructorId, courseId, { passingScore: 40 }),
        ).rejects.toBe(error);
        expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('responde 409 si el nombre ya existe en el workspace', async () => {
        tx.course.update.mockRejectedValue(prismaError('P2002'));

        await expect(
          service.updateCourse(workspaceId, instructorId, courseId, { name: 'Repetido' }),
        ).rejects.toThrow(new ConflictException('Ya existe un curso con ese título en el workspace'));
      });

      it('propaga otros errores de base de datos', async () => {
        const error = prismaError('P2025');
        tx.course.update.mockRejectedValue(error);

        await expect(
          service.updateCourse(workspaceId, instructorId, courseId, { name: 'Nuevo nombre' }),
        ).rejects.toBe(error);
      });

      it('registra el evento y devuelve el curso como getCourse', async () => {
        const result = await service.updateCourse(workspaceId, instructorId, courseId, {
          name: 'Nuevo nombre',
        });

        expect(tx.auditEvent.create).toHaveBeenCalledWith({
          data: {
            workspaceId,
            authorUserId: instructorId,
            entityType: 'course',
            entityId: courseId,
            description: 'Curso "Nuevo nombre" editado',
          },
        });
        expect(result).toMatchObject({ ...detail, readiness: expect.any(Object) });
      });
    });

    describe('publish', () => {
      const mockDraft = ({ versions = [{ id: draft.id }], hasInstructor = true } = {}) =>
        tx.course.findUnique.mockResolvedValue({
          title: 'Inducción de seguridad',
          instructorId: hasInstructor ? instructorId : null,
          versions,
        });

      beforeEach(() => {
        tx.courseVersion.findUniqueOrThrow.mockResolvedValue(completeVersion);
        tx.courseVersion.updateMany.mockResolvedValue({ count: 1 });
      });

      it('responde 409 si no hay borrador', async () => {
        mockDraft({ versions: [] });

        await expect(service.publish(workspaceId, instructorId, courseId)).rejects.toThrow(
          new ConflictException('El curso ya está publicado y no se puede editar'),
        );
        expect(tx.courseVersion.updateMany).not.toHaveBeenCalled();
      });

      it('responde 422 con la lista de faltantes si el curso está incompleto', async () => {
        mockDraft();
        tx.courseVersion.findUniqueOrThrow.mockResolvedValue({
          modules: [{ title: 'Introducción', resources: [] }],
          questions: [],
        });

        const error = await service.publish(workspaceId, instructorId, courseId).catch((e) => e);

        expect(error).toBeInstanceOf(UnprocessableEntityException);
        expect(error.getResponse()).toEqual({
          message: ['El módulo "Introducción" no tiene archivo', 'Agrega al menos una pregunta'],
          error: 'Unprocessable Entity',
          statusCode: 422,
        });
        expect(tx.courseVersion.updateMany).not.toHaveBeenCalled();
      });

      it('cuenta como faltante que el curso no tenga instructor', async () => {
        mockDraft({ hasInstructor: false });

        await expect(service.publish(workspaceId, instructorId, courseId)).rejects.toBeInstanceOf(
          UnprocessableEntityException,
        );
      });

      it('responde 409 si otra solicitud publicó el borrador primero', async () => {
        mockDraft();
        tx.courseVersion.updateMany
          .mockResolvedValueOnce({ count: 0 })
          .mockResolvedValueOnce({ count: 0 });

        await expect(service.publish(workspaceId, instructorId, courseId)).rejects.toBeInstanceOf(
          ConflictException,
        );
        expect(tx.auditEvent.create).not.toHaveBeenCalled();
      });

      it('retira la versión publicada anterior, publica el borrador y registra el aviso', async () => {
        mockDraft();

        const result = await service.publish(workspaceId, instructorId, courseId);

        expect(result).toEqual({ id: courseId, status: 'published', publishedAt: expect.any(Date) });
        expect(tx.courseVersion.updateMany).toHaveBeenNthCalledWith(1, {
          where: { courseId, status: 'published' },
          data: { status: 'retired' },
        });
        expect(tx.courseVersion.updateMany).toHaveBeenNthCalledWith(2, {
          where: { id: draft.id, status: 'draft' },
          data: { status: 'published', publishedAt: result.publishedAt },
        });
        expect(tx.auditEvent.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            entityType: 'course',
            entityId: courseId,
            description: 'Curso "Inducción de seguridad" publicado: listo para asignar',
          }),
        });
      });
    });
  });
});
