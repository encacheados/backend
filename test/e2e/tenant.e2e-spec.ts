import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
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

// Requiere Postgres con las migraciones aplicadas (npm run db:up && npm run db:deploy).
describe('Multi-tenant (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  const tokens: Record<string, string> = {};

  const newMember = () => ({ ...randomUserData(), password: 'secreto123' });
  const membersPath = (workspaceId: string) => `/api/workspaces/${workspaceId}/members`;
  const coursesPath = (workspaceId: string) => `/api/workspaces/${workspaceId}/courses`;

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
    const jwt = app.get(JwtService);
    for (const user of ['adminA', 'collaboratorA', 'adminB'] as const) {
      tokens[user] = `Bearer ${await jwt.signAsync({ sub: data[user] })}`;
    }
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await app.close();
  });

  describe('GET /api/me/workspaces', () => {
    it('lista solo los workspaces del usuario, sin pedir X-Workspace-Id', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/me/workspaces')
        .set('Authorization', tokens.adminA)
        .expect(200);

      expect(response.body).toEqual([
        { id: data.workspaceA, name: expect.any(String), role: 'admin' },
      ]);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer()).get('/api/me/workspaces').expect(401);
    });
  });

  describe('GET /api/me/assignments', () => {
    it('lista las asignaciones del workspace indicado en X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get('/api/me/assignments')
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200, []);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get('/api/me/assignments')
        .set('Authorization', tokens.collaboratorA)
        .expect(400);
    });

    it('responde 403 si el usuario no es miembro del workspace del header', async () => {
      await request(app.getHttpServer())
        .get('/api/me/assignments')
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(403);
    });
  });

  describe('POST /api/workspaces/:workspaceId/courses', () => {
    it('crea el curso en el workspace del admin', async () => {
      const title = `Curso ${randomUserData().name}`;

      await request(app.getHttpServer())
        .post(coursesPath(data.workspaceA))
        .set('Authorization', tokens.adminA)
        .send({ title })
        .expect(201, { title });

      await expect(
        prisma.course.count({ where: { title, workspaceId: data.workspaceA } }),
      ).resolves.toBe(1);
    });

    it('responde 409 si el título ya existe en el workspace', async () => {
      const title = `Curso ${randomUserData().name}`;
      const create = () =>
        request(app.getHttpServer())
          .post(coursesPath(data.workspaceA))
          .set('Authorization', tokens.adminA)
          .send({ title });

      await create().expect(201);
      await create().expect(409);
    });

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .post(coursesPath(data.workspaceA))
        .set('Authorization', tokens.collaboratorA)
        .send({ title: 'Curso' })
        .expect(403);
    });

    it('responde 403 si el usuario no es miembro del workspace', async () => {
      await request(app.getHttpServer())
        .post(coursesPath(data.workspaceB))
        .set('Authorization', tokens.adminA)
        .send({ title: 'Curso' })
        .expect(403);
    });
  });

  describe('POST /api/workspaces/:workspaceId/members', () => {
    it('agrega el miembro y registra la auditoría en el workspace del admin', async () => {
      const member = newMember();

      const response = await request(app.getHttpServer())
        .post(membersPath(data.workspaceA))
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send(member)
        .expect(201);

      const userId = response.body.id;
      await expect(
        prisma.userWorkspace.findUnique({
          where: { userId_workspaceId: { userId, workspaceId: data.workspaceA } },
        }),
      ).resolves.toMatchObject({ role: 'collaborator', status: 'active' });
      await expect(
        prisma.auditEvent.count({ where: { entityId: userId, workspaceId: data.workspaceA } }),
      ).resolves.toBe(1);
    });

    it('responde 403 si el usuario no es miembro del workspace', async () => {
      await request(app.getHttpServer())
        .post(membersPath(data.workspaceB))
        .set('Authorization', tokens.adminA)
        .send(newMember())
        .expect(403);
    });

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .post(membersPath(data.workspaceA))
        .set('Authorization', tokens.collaboratorA)
        .send(newMember())
        .expect(403);
    });

    it('responde 400 si el header y la ruta apuntan a workspaces distintos', async () => {
      await request(app.getHttpServer())
        .post(membersPath(data.workspaceA))
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceB)
        .send(newMember())
        .expect(400);
    });

    it('responde 400 si X-Workspace-Id no es un UUID', async () => {
      await request(app.getHttpServer())
        .post(membersPath(data.workspaceA))
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', 'no-es-uuid')
        .send(newMember())
        .expect(400);
    });
  });
});
