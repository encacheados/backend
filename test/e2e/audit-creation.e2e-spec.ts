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

type Method = 'get' | 'post' | 'patch';

describe('Creación de auditorías (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let adminToken: string;
  let auditor: { id: string; token: string };
  let collaborators: string[];
  let north: string;
  let south: string;
  let solo: string;
  let audited: { id: string; title: string; versionId: string };
  let unassigned: { id: string; title: string; versionId: string };
  let soloCourse: { id: string; title: string; versionId: string };
  const northDueAt = '2030-01-15T20:00:00.000Z';

  const tokenFor = async (userId: string) =>
    `Bearer ${await app.get(JwtService).signAsync({ sub: userId })}`;

  const call = (method: Method, path: string, token = adminToken, workspaceId = data.workspaceA) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', token)
      .set('X-Workspace-Id', workspaceId);

  const createCollaborator = async (): Promise<string> => {
    const account = randomUserData();
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ ...account, password: 'secreto123' })
      .expect(201);
    await call('post', '/workspaces/members').send({ rut: account.rut }).expect(201);
    return body.id as string;
  };

  const createTeam = async (name: string, memberIds: string[]): Promise<string> => {
    const { body } = await call('post', '/teams').send({ name, membersIds: memberIds }).expect(201);
    return body.id as string;
  };

  const createPublishedCourse = async (workspaceId = data.workspaceA) => {
    const title = `Curso ${randomUUID().slice(0, 8)}`;
    const course = await prisma.course.create({
      data: {
        title,
        workspaceId,
        versions: {
          create: {
            status: 'published',
            publishedAt: new Date(),
            modules: { create: [{ title: 'Módulo 1', position: 1 }] },
          },
        },
      },
      select: { id: true, versions: { select: { id: true } } },
    });
    return { id: course.id, title, versionId: course.versions[0].id };
  };

  const assign = (courseId: string, teamId: string, dueAt?: string) =>
    call('post', '/assignments').send({ courseId, teamId, ...(dueAt && { dueAt }) }).expect(201);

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
    adminToken = await tokenFor(data.adminA);

    const auditorUser = await prisma.user.create({
      data: {
        ...randomUserData(),
        passHash: 'no-se-usa',
        memberships: { create: { workspaceId: data.workspaceA, role: UserRole.auditor } },
      },
    });
    auditor = { id: auditorUser.id, token: await tokenFor(auditorUser.id) };

    collaborators = [await createCollaborator(), await createCollaborator(), await createCollaborator()];
    const [ana, beto, caro] = collaborators;
    north = await createTeam(`Norte ${randomUUID().slice(0, 6)}`, [ana, beto]);
    south = await createTeam(`Sur ${randomUUID().slice(0, 6)}`, [beto, caro]);
    solo = await createTeam(`Solo ${randomUUID().slice(0, 6)}`, [await createCollaborator()]);

    audited = await createPublishedCourse();
    unassigned = await createPublishedCourse();
    soloCourse = await createPublishedCourse();
    await assign(audited.id, north, northDueAt);
    await assign(audited.id, south);
    await assign(soloCourse.id, solo);
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await app.close();
  });

  describe('GET /api/courses?auditEligible=true', () => {
    it('solo incluye cursos con un equipo asignado que tenga colaboradores activos', async () => {
      const { body } = await call('get', '/courses?status=published&auditEligible=true').expect(200);

      const ids = body.courses.map(({ id }: { id: string }) => id);
      expect(ids).toEqual(expect.arrayContaining([audited.id, soloCourse.id]));
      expect(ids).not.toContain(unassigned.id);
      expect(body.total).toBe(2);
    });

    it('calcula el total con el filtro aunque pagine', async () => {
      const { body } = await call('get', '/courses?status=published&auditEligible=true&skip=0&take=1').expect(200);

      expect(body.courses).toHaveLength(1);
      expect(body.total).toBe(2);
    });
  });

  describe('GET /api/courses/:courseId/audit-teams', () => {
    it('devuelve los equipos con el curso, sus colaboradores activos y su plazo', async () => {
      const { body } = await call('get', `/courses/${audited.id}/audit-teams`).expect(200);

      expect(body.course).toEqual({ id: audited.id, title: audited.title, courseVersionId: audited.versionId });
      expect(body.teams).toEqual(
        [
          { id: north, activeCollaboratorCount: 2, dueAt: northDueAt },
          { id: south, activeCollaboratorCount: 2, dueAt: null },
        ].map((team) => expect.objectContaining(team)),
      );
    });

    it('devuelve teams vacío si ningún equipo tiene el curso', async () => {
      const { body } = await call('get', `/courses/${unassigned.id}/audit-teams`).expect(200);

      expect(body.teams).toEqual([]);
    });

    it('responde 404 con un curso de otro workspace o inexistente', async () => {
      const foreign = await createPublishedCourse(data.workspaceB);

      await call('get', `/courses/${foreign.id}/audit-teams`).expect(404);
      await call('get', `/courses/${randomUUID()}/audit-teams`).expect(404);
    });

    it('responde 400 si el id no es un UUID y 403 si no es admin', async () => {
      await call('get', '/courses/no-es-uuid/audit-teams').expect(400);
      await call('get', `/courses/${audited.id}/audit-teams`, auditor.token).expect(403);
    });
  });

  describe('POST /api/audits', () => {
    it('crea la fotografía y el auditor la ve con las personas contadas una vez', async () => {
      const { body } = await call('post', '/audits')
        .send({ auditorId: auditor.id, courseId: audited.id, teamIds: [south, north] })
        .expect(201);

      expect(body).toMatchObject({
        auditor: { id: auditor.id },
        course: { id: audited.id, title: audited.title, courseVersionId: audited.versionId },
      });
      expect(body.teams.map(({ id }: { id: string }) => id).sort()).toEqual([north, south].sort());

      const { body: detail } = await call('get', `/me/audits/${body.id}`, auditor.token).expect(200);
      expect(detail.aggregate).toMatchObject({
        uniqueMemberCount: 3,
        summary: { assigned: 4, completedOnTime: 0, completedLate: 0, overdueIncomplete: 0, active: 4 },
      });

      await expect(
        prisma.complianceAudit.findUnique({ where: { id: body.id }, select: { createdById: true } }),
      ).resolves.toEqual({ createdById: data.adminA });
      await expect(
        prisma.auditEvent.findFirst({ where: { entityId: body.id }, select: { authorUserId: true } }),
      ).resolves.toEqual({ authorUserId: data.adminA });
    });

    it('la fotografía no cambia si después cambia el equipo', async () => {
      const { body } = await call('post', '/audits')
        .send({ auditorId: auditor.id, courseId: audited.id, teamIds: [north] })
        .expect(201);

      await call('patch', '/teams/remove-members').send({ teamId: north, membersIds: [collaborators[0]] }).expect(200);

      const { body: detail } = await call('get', `/me/audits/${body.id}`, auditor.token).expect(200);
      expect(detail.aggregate.summary.assigned).toBe(2);
    });

    it('responde 409 sin crear nada si un equipo se quedó sin colaboradores activos', async () => {
      const [member] = (
        await prisma.teamUser.findMany({ where: { teamId: solo, leftAt: null }, select: { userId: true } })
      ).map(({ userId }) => userId);
      await call('patch', '/teams/remove-members').send({ teamId: solo, membersIds: [member] }).expect(200);
      const before = await prisma.complianceAudit.count({ where: { workspaceId: data.workspaceA } });

      await call('post', '/audits')
        .send({ auditorId: auditor.id, courseId: soloCourse.id, teamIds: [solo] })
        .expect(409);
      await expect(prisma.complianceAudit.count({ where: { workspaceId: data.workspaceA } })).resolves.toBe(before);
    });

    it('responde 409 si un equipo no tiene el curso asignado', async () => {
      await call('post', '/audits')
        .send({ auditorId: auditor.id, courseId: audited.id, teamIds: [north, solo] })
        .expect(409);
    });

    it('responde 409 si la persona elegida no es auditor', async () => {
      await call('post', '/audits')
        .send({ auditorId: data.collaboratorA, courseId: audited.id, teamIds: [north] })
        .expect(409);
    });

    it('responde 404 si el curso es de otro workspace', async () => {
      const foreign = await createPublishedCourse(data.workspaceB);

      await call('post', '/audits')
        .send({ auditorId: auditor.id, courseId: foreign.id, teamIds: [north] })
        .expect(404);
    });

    it.each([
      ['vacía', () => []],
      ['con repetidos', () => [north, north]],
      ['con ids inválidos', () => ['no-es-uuid']],
    ])('responde 400 con una lista de equipos %s', async (_label, teamIds) => {
      await call('post', '/audits')
        .send({ auditorId: auditor.id, courseId: audited.id, teamIds: teamIds() })
        .expect(400);
    });

    it('responde 403 si quien llama no es admin', async () => {
      await call('post', '/audits', auditor.token)
        .send({ auditorId: auditor.id, courseId: audited.id, teamIds: [north] })
        .expect(403);
    });
  });
});
