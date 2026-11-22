import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { AuditCreationService } from './audit-creation.service';

describe('AuditCreationService', () => {
  let service: AuditCreationService;
  const tx = {
    course: { findUnique: jest.fn() },
    userWorkspace: { findUnique: jest.fn() },
    teamCourse: { findMany: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
    complianceAudit: { create: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = {
    ...tx,
    $transaction: jest.fn((operation: (client: typeof tx) => unknown) => operation(tx)),
  };

  const workspaceId = 'ws-1';
  const authorId = 'admin-1';
  const auditorId = 'auditor-1';
  const courseId = 'course-1';
  const course = { id: courseId, title: 'Seguridad en obra', versions: [{ id: 'version-2' }] };
  const dueAt = new Date('2000-01-01T00:00:00Z');
  const teamCourse = (id: string, name: string, memberIds: string[], due: Date | null = null) => ({
    dueAt: due,
    team: { id, name, members: memberIds.map((userId) => ({ userId })) },
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [AuditCreationService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(AuditCreationService);
  });

  describe('listEligibleTeams', () => {
    it('responde 404 si el curso no existe en el workspace', async () => {
      tenantPrisma.course.findUnique.mockResolvedValue(null);

      await expect(service.listEligibleTeams(courseId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('sin versión publicada devuelve el curso sin equipos', async () => {
      tenantPrisma.course.findUnique.mockResolvedValue({ ...course, versions: [] });

      await expect(service.listEligibleTeams(courseId)).resolves.toEqual({
        course: { id: courseId, title: course.title, courseVersionId: null },
        teams: [],
      });
      expect(tenantPrisma.teamCourse.findMany).not.toHaveBeenCalled();
    });

    it('devuelve los equipos de la versión publicada con sus colaboradores activos y plazo', async () => {
      tenantPrisma.course.findUnique.mockResolvedValue(course);
      tenantPrisma.teamCourse.findMany.mockResolvedValue([
        { dueAt, team: { id: 'team-n', name: 'Cuadrilla Norte', _count: { members: 5 } } },
      ]);

      await expect(service.listEligibleTeams(courseId)).resolves.toEqual({
        course: { id: courseId, title: course.title, courseVersionId: 'version-2' },
        teams: [{ id: 'team-n', name: 'Cuadrilla Norte', activeCollaboratorCount: 5, dueAt }],
      });
      expect(tenantPrisma.teamCourse.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ courseVersionId: 'version-2' }),
          orderBy: { team: { name: 'asc' } },
        }),
      );
    });
  });

  describe('create', () => {
    const dto = { auditorId, courseId, teamIds: ['team-n', 'team-s'] };

    beforeEach(() => {
      tx.course.findUnique.mockResolvedValue(course);
      tx.userWorkspace.findUnique.mockResolvedValue({
        role: 'auditor',
        status: 'active',
        user: { name: 'Daniela Fuentes' },
      });
      tx.teamCourse.findMany.mockResolvedValue([
        teamCourse('team-n', 'Cuadrilla Norte', ['ana', 'beto'], dueAt),
        teamCourse('team-s', 'Cuadrilla Sur', ['beto', 'caro']),
      ]);
      tx.courseAssignment.findMany.mockResolvedValue([
        { userId: 'ana', status: 'completed', completedAt: new Date('1999-12-01T00:00:00Z') },
        { userId: 'beto', status: 'pending', completedAt: null },
      ]);
      tx.complianceAudit.create.mockResolvedValue({ id: 'audit-1' });
    });

    it('responde 404 si el curso no existe', async () => {
      tx.course.findUnique.mockResolvedValue(null);

      await expect(service.create(workspaceId, authorId, dto)).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.complianceAudit.create).not.toHaveBeenCalled();
    });

    it('responde 409 si el curso no tiene versión publicada', async () => {
      tx.course.findUnique.mockResolvedValue({ ...course, versions: [] });

      await expect(service.create(workspaceId, authorId, dto)).rejects.toBeInstanceOf(ConflictException);
    });

    it.each([
      ['no es miembro', null],
      ['no es auditor', { role: 'collaborator', status: 'active', user: { name: 'X' } }],
      ['está inactivo', { role: 'auditor', status: 'inactive', user: { name: 'X' } }],
    ])('responde 409 si la persona elegida %s', async (_label, membership) => {
      tx.userWorkspace.findUnique.mockResolvedValue(membership);

      await expect(service.create(workspaceId, authorId, dto)).rejects.toBeInstanceOf(ConflictException);
      expect(tx.complianceAudit.create).not.toHaveBeenCalled();
    });

    it('responde 409 sin crear nada si algún equipo dejó de ser elegible', async () => {
      tx.teamCourse.findMany.mockResolvedValue([teamCourse('team-n', 'Cuadrilla Norte', ['ana'])]);

      await expect(service.create(workspaceId, authorId, dto)).rejects.toBeInstanceOf(ConflictException);
      expect(tx.complianceAudit.create).not.toHaveBeenCalled();
      expect(tx.auditEvent.create).not.toHaveBeenCalled();
    });

    it('busca solo los equipos elegidos con la versión publicada', async () => {
      await service.create(workspaceId, authorId, dto);

      expect(tx.teamCourse.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ courseVersionId: 'version-2', teamId: { in: dto.teamIds } }),
        }),
      );
      expect(tx.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: { in: ['ana', 'beto', 'caro'] }, courseVersion: { courseId } },
        }),
      );
    });

    it('guarda la fotografía por equipo, el creador y las personas únicas', async () => {
      await service.create(workspaceId, authorId, dto);

      const { data } = tx.complianceAudit.create.mock.calls[0][0];
      expect(data).toMatchObject({ workspaceId, auditorId, createdById: authorId, uniqueMemberCount: 2 });
      expect(data.targets.create).toEqual([
        {
          teamId: 'team-n',
          teamName: 'Cuadrilla Norte',
          courseId,
          courseVersionId: 'version-2',
          courseTitle: course.title,
          dueAt,
          assigned: 2,
          completedOnTime: 1,
          completedLate: 0,
          overdueIncomplete: 1,
          inProgress: 0,
        },
        {
          teamId: 'team-s',
          teamName: 'Cuadrilla Sur',
          courseId,
          courseVersionId: 'version-2',
          courseTitle: course.title,
          dueAt: null,
          assigned: 1,
          completedOnTime: 0,
          completedLate: 0,
          overdueIncomplete: 0,
          inProgress: 1,
        },
      ]);
    });

    it('registra quién la creó y devuelve el resumen', async () => {
      const result = await service.create(workspaceId, authorId, dto);

      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: authorId,
          entityType: 'auditor',
          entityId: 'audit-1',
          description: 'Auditoría de "Seguridad en obra" creada para Daniela Fuentes con 2 equipo(s)',
        },
      });
      expect(result).toEqual({
        id: 'audit-1',
        capturedAt: tx.complianceAudit.create.mock.calls[0][0].data.capturedAt,
        auditor: { id: auditorId, name: 'Daniela Fuentes' },
        course: { id: courseId, title: course.title, courseVersionId: 'version-2' },
        teams: [
          { id: 'team-n', name: 'Cuadrilla Norte' },
          { id: 'team-s', name: 'Cuadrilla Sur' },
        ],
      });
    });
  });
});
