import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  TenantFixtures,
  createTenantFixtures,
  deleteTenantFixtures,
  randomUserData,
} from '../support/tenant-fixtures';

type Method = 'get' | 'post' | 'delete';

describe('Métricas de admin (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let adminToken: string;
  let ana: { id: string; name: string; token: string };
  let beto: { id: string; name: string; token: string };
  let north: { id: string; name: string };
  let south: { id: string; name: string };
  let safety: { id: string; title: string; moduleIds: string[] };
  let privacy: { id: string; title: string; moduleIds: string[] };
  const dueAt = '2030-01-15T20:00:00.000Z';

  const tokenFor = async (userId: string) =>
    `Bearer ${await app.get(JwtService).signAsync({ sub: userId })}`;

  const call = (method: Method, path: string, token = adminToken) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', token)
      .set('X-Workspace-Id', data.workspaceA);

  const createCollaborator = async () => {
    const account = randomUserData();
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ ...account, password: 'secreto123' })
      .expect(201);
    await call('post', '/workspaces/members').send({ rut: account.rut }).expect(201);
    return { id: body.id as string, name: account.name, token: `Bearer ${body.accessToken}` };
  };

  const createTeam = async (prefix: string, memberIds: string[]) => {
    const name = `${prefix} ${randomUUID().slice(0, 6)}`;
    const { body } = await call('post', '/teams').send({ name, membersIds: memberIds }).expect(201);
    return { id: body.id as string, name };
  };

  const createPublishedCourse = async (title: string) => {
    const course = await prisma.course.create({
      data: {
        title,
        workspaceId: data.workspaceA,
        versions: {
          create: {
            status: 'published',
            publishedAt: new Date(),
            modules: {
              create: [
                { title: 'Módulo 1', position: 1 },
                { title: 'Módulo 2', position: 2 },
              ],
            },
          },
        },
      },
      select: {
        id: true,
        versions: { select: { modules: { select: { id: true }, orderBy: { position: 'asc' } } } },
      },
    });
    return { id: course.id, title, moduleIds: course.versions[0].modules.map(({ id }) => id) };
  };

  const assign = (courseId: string, teamId: string) =>
    call('post', '/assignments').send({ courseId, teamId, dueAt }).expect(201);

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

    ana = await createCollaborator();
    beto = await createCollaborator();
    north = await createTeam('Norte', [ana.id, beto.id]);
    south = await createTeam('Sur', [beto.id]);
    safety = await createPublishedCourse('A Seguridad en obra');
    privacy = await createPublishedCourse('B Datos personales');
    await assign(safety.id, north.id);
    await assign(safety.id, south.id);
    await assign(privacy.id, north.id);
    await prisma.teamCourse.updateMany({
      where: { teamId: north.id, courseVersion: { courseId: privacy.id } },
      data: {
        assignedAt: new Date('2019-12-01T00:00:00.000Z'),
        dueAt: new Date('2020-01-01T00:00:00.000Z'),
      },
    });
    await call(
      'post',
      `/me/courses/${safety.id}/modules/${safety.moduleIds[0]}/complete`,
      ana.token,
    ).expect(200);
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await app.close();
  });

  describe('GET /api/metrics/collaborators/:userId', () => {
    it('devuelve lo mismo que /me/metrics de la persona, más sus datos y equipos', async () => {
      const { body: own } = await call('get', '/me/metrics', ana.token).expect(200);
      const { body } = await call('get', `/metrics/collaborators/${ana.id}`).expect(200);

      expect(body).toEqual({
        member: { id: ana.id, name: ana.name, status: 'active', teams: [north] },
        ...own,
      });
      expect(body.summary).toEqual({ assigned: 2, completed: 0, overdueIncomplete: 1, active: 1 });
    });

    it('responde 404 si la persona no es colaboradora del workspace', async () => {
      await call('get', `/metrics/collaborators/${data.adminA}`).expect(404);
      await call('get', `/metrics/collaborators/${data.adminB}`).expect(404);
    });

    it('responde 400 si el id no es un UUID', async () => {
      await call('get', '/metrics/collaborators/no-es-uuid').expect(400);
    });

    it('responde 403 si quien llama no es admin', async () => {
      await call('get', `/metrics/collaborators/${ana.id}`, ana.token).expect(403);
    });
  });

  describe('GET /api/metrics/teams/:teamId', () => {
    it('cuenta con el plazo del equipo y suma los módulos de sus integrantes', async () => {
      const { body } = await call('get', `/metrics/teams/${north.id}`).expect(200);

      expect(body).toEqual({
        team: north,
        summary: { assigned: 4, completed: 0, overdueIncomplete: 2, active: 2 },
        courses: [
          {
            courseId: safety.id,
            title: safety.title,
            completedModules: 1,
            totalModules: 4,
            assigned: 2,
            completed: 0,
            overdueIncomplete: 0,
            active: 2,
          },
          {
            courseId: privacy.id,
            title: privacy.title,
            completedModules: 0,
            totalModules: 4,
            assigned: 2,
            completed: 0,
            overdueIncomplete: 2,
            active: 0,
          },
        ],
        members: expect.arrayContaining([
          {
            id: ana.id,
            name: ana.name,
            status: 'active',
            summary: { assigned: 2, completed: 0, overdueIncomplete: 1, active: 1 },
          },
          {
            id: beto.id,
            name: beto.name,
            status: 'active',
            summary: { assigned: 2, completed: 0, overdueIncomplete: 1, active: 1 },
          },
        ]),
      });
      expect(body.members).toHaveLength(2);
    });

    it('no considera el plazo de otro equipo de la persona', async () => {
      const { body } = await call('get', `/metrics/teams/${south.id}`).expect(200);

      expect(body.summary).toEqual({ assigned: 1, completed: 0, overdueIncomplete: 0, active: 1 });
      expect(body.courses.map(({ courseId }: { courseId: string }) => courseId)).toEqual([
        safety.id,
      ]);
    });

    it('responde 404 si el equipo es de otro workspace', async () => {
      await call('get', `/metrics/teams/${data.teamB}`).expect(404);
    });

    it('responde 400 si el id no es un UUID', async () => {
      await call('get', '/metrics/teams/no-es-uuid').expect(400);
    });

    it('responde 403 si quien llama no es admin', async () => {
      await call('get', `/metrics/teams/${north.id}`, ana.token).expect(403);
    });

    it('deja fuera a un colaborador desactivado', async () => {
      await call('delete', `/workspaces/members/${beto.id}`).expect(204);

      const { body } = await call('get', `/metrics/teams/${north.id}`).expect(200);

      expect(body.members.map(({ id }: { id: string }) => id)).toEqual([ana.id]);
      expect(body.summary).toEqual({ assigned: 2, completed: 0, overdueIncomplete: 1, active: 1 });
    });
  });
});
