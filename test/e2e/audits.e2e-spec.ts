import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { UserRole } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  TenantFixtures,
  createTenantFixtures,
  deleteTenantFixtures,
  randomUserData,
} from '../support/tenant-fixtures';

interface SeedCourse {
  courseId: string;
  courseVersionId: string;
  courseTitle: string;
}

interface SeedTeam {
  teamId: string;
  teamName: string;
}

describe('Auditorías (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let auditor: { id: string; token: string };
  let otherAuditor: { id: string; token: string };
  let course: SeedCourse;
  let north: SeedTeam;
  let south: SeedTeam;
  let olderAuditId: string;
  let newerAuditId: string;
  let foreignAuditId: string;
  let otherWorkspaceAuditId: string;

  const tokenFor = async (userId: string) =>
    `Bearer ${await app.get(JwtService).signAsync({ sub: userId })}`;

  const call = (path: string, token: string, workspaceId = data.workspaceA) =>
    request(app.getHttpServer())
      .get(`/api${path}`)
      .set('Authorization', token)
      .set('X-Workspace-Id', workspaceId);

  const createMember = async (workspaceId: string, role: UserRole) => {
    const user = await prisma.user.create({
      data: { ...randomUserData(), passHash: 'no-se-usa', memberships: { create: { workspaceId, role } } },
    });
    return { id: user.id, token: await tokenFor(user.id) };
  };

  const createCourse = async (workspaceId: string): Promise<SeedCourse> => {
    const courseTitle = `Curso ${randomUUID().slice(0, 8)}`;
    const created = await prisma.course.create({
      data: {
        title: courseTitle,
        workspaceId,
        versions: { create: { status: 'published', publishedAt: new Date() } },
      },
      select: { id: true, versions: { select: { id: true } } },
    });
    return { courseId: created.id, courseVersionId: created.versions[0].id, courseTitle };
  };

  const createTeam = async (workspaceId: string, teamName: string): Promise<SeedTeam> => {
    const team = await prisma.team.create({ data: { workspaceId, name: teamName } });
    return { teamId: team.id, teamName };
  };

  const createAudit = async (
    workspaceId: string,
    auditorId: string,
    capturedAt: Date,
    targets: (SeedTeam & SeedCourse & { dueAt?: Date | null; counts?: number[] })[],
  ) => {
    const audit = await prisma.complianceAudit.create({
      data: {
        workspaceId,
        auditorId,
        capturedAt,
        uniqueMemberCount: 8,
        targets: {
          create: targets.map(({ counts = [0, 0, 0, 0, 0], dueAt = null, ...target }) => ({
            ...target,
            dueAt,
            assigned: counts[0],
            completedOnTime: counts[1],
            completedLate: counts[2],
            overdueIncomplete: counts[3],
            inProgress: counts[4],
          })),
        },
      },
    });
    return audit.id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    data = await createTenantFixtures(prisma);
    auditor = await createMember(data.workspaceA, UserRole.auditor);
    otherAuditor = await createMember(data.workspaceA, UserRole.auditor);
    course = await createCourse(data.workspaceA);
    north = await createTeam(data.workspaceA, 'Cuadrilla Norte');
    south = await createTeam(data.workspaceA, 'Cuadrilla Sur');

    olderAuditId = await createAudit(data.workspaceA, auditor.id, new Date('2026-11-01T12:00:00Z'), [
      { ...north, ...course },
    ]);
    newerAuditId = await createAudit(data.workspaceA, auditor.id, new Date('2026-11-21T18:30:00Z'), [
      { ...south, ...course, counts: [4, 1, 1, 0, 2] },
      { ...north, ...course, dueAt: new Date('2026-12-15T20:00:00Z'), counts: [5, 3, 0, 1, 1] },
    ]);
    foreignAuditId = await createAudit(data.workspaceA, otherAuditor.id, new Date(), [
      { ...north, ...course },
    ]);

    const auditorB = await createMember(data.workspaceB, UserRole.auditor);
    const courseB = await createCourse(data.workspaceB);
    otherWorkspaceAuditId = await createAudit(data.workspaceB, auditorB.id, new Date(), [
      { teamId: data.teamB, teamName: 'Equipo', ...courseB },
    ]);
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await app.close();
  });

  describe('GET /api/me/audits', () => {
    it('lista solo las auditorías del auditor, de la más reciente a la más antigua', async () => {
      const { body } = await call('/me/audits', auditor.token).expect(200);

      expect(body).toEqual({
        audits: [
          {
            id: newerAuditId,
            capturedAt: '2026-11-21T18:30:00.000Z',
            courses: [{ id: course.courseId, title: course.courseTitle }],
            teams: [
              { id: north.teamId, name: 'Cuadrilla Norte' },
              { id: south.teamId, name: 'Cuadrilla Sur' },
            ],
          },
          {
            id: olderAuditId,
            capturedAt: '2026-11-01T12:00:00.000Z',
            courses: [{ id: course.courseId, title: course.courseTitle }],
            teams: [{ id: north.teamId, name: 'Cuadrilla Norte' }],
          },
        ],
        total: 2,
      });
    });

    it('pagina con skip y take', async () => {
      const { body } = await call('/me/audits?skip=1&take=1', auditor.token).expect(200);

      expect(body.audits.map(({ id }: { id: string }) => id)).toEqual([olderAuditId]);
      expect(body.total).toBe(2);
    });

    it('responde una lista vacía a un auditor sin auditorías', async () => {
      const lonely = await createMember(data.workspaceA, UserRole.auditor);

      await call('/me/audits', lonely.token).expect(200, { audits: [], total: 0 });
    });

    it('responde 400 con una paginación inválida', async () => {
      await call('/me/audits?take=101', auditor.token).expect(400);
    });

    it.each(['adminA', 'collaboratorA', 'instructorA'] as const)(
      'responde 403 a quien no es auditor (%s)',
      async (member) => {
        await call('/me/audits', await tokenFor(data[member])).expect(403);
      },
    );
  });

  describe('GET /api/me/audits/:auditId', () => {
    it('devuelve los valores guardados por par y su suma', async () => {
      await call(`/me/audits/${newerAuditId}`, auditor.token).expect(200, {
        id: newerAuditId,
        capturedAt: '2026-11-21T18:30:00.000Z',
        aggregate: {
          uniqueMemberCount: 8,
          summary: { assigned: 9, completedOnTime: 4, completedLate: 1, overdueIncomplete: 1, active: 3 },
          compliancePercentage: 44,
        },
        targets: [
          {
            team: { id: north.teamId, name: 'Cuadrilla Norte' },
            course: { id: course.courseId, title: course.courseTitle, courseVersionId: course.courseVersionId },
            dueAt: '2026-12-15T20:00:00.000Z',
            summary: { assigned: 5, completedOnTime: 3, completedLate: 0, overdueIncomplete: 1, active: 1 },
            compliancePercentage: 60,
          },
          {
            team: { id: south.teamId, name: 'Cuadrilla Sur' },
            course: { id: course.courseId, title: course.courseTitle, courseVersionId: course.courseVersionId },
            dueAt: null,
            summary: { assigned: 4, completedOnTime: 1, completedLate: 1, overdueIncomplete: 0, active: 2 },
            compliancePercentage: 25,
          },
        ],
      });
    });

    it('conserva el nombre del equipo aunque cambie después', async () => {
      await prisma.team.update({ where: { id: south.teamId }, data: { name: 'Cuadrilla Renombrada' } });

      const { body } = await call(`/me/audits/${newerAuditId}`, auditor.token).expect(200);

      expect(body.targets.map(({ team }: { team: { name: string } }) => team.name)).toEqual([
        'Cuadrilla Norte',
        'Cuadrilla Sur',
      ]);
    });

    it('deja el cumplimiento en null si no había asignaciones', async () => {
      const { body } = await call(`/me/audits/${olderAuditId}`, auditor.token).expect(200);

      expect(body.aggregate.compliancePercentage).toBeNull();
    });

    it('responde 404 si la auditoría es de otro auditor', async () => {
      await call(`/me/audits/${foreignAuditId}`, auditor.token).expect(404);
    });

    it('responde 404 si la auditoría es de otro workspace', async () => {
      await call(`/me/audits/${otherWorkspaceAuditId}`, auditor.token).expect(404);
    });

    it('responde 404 si la auditoría no existe', async () => {
      await call(`/me/audits/${randomUUID()}`, auditor.token).expect(404);
    });

    it('responde 400 si el id no es un UUID', async () => {
      await call('/me/audits/no-es-uuid', auditor.token).expect(400);
    });

    it('responde 403 a un admin aunque la auditoría exista', async () => {
      await call(`/me/audits/${newerAuditId}`, await tokenFor(data.adminA)).expect(403);
    });
  });
});
