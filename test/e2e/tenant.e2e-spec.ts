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
  const membersPath = '/api/workspace/members';
  const coursesPath = '/api/courses';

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
        {
          id: data.workspaceA,
          name: expect.any(String),
          role: 'admin',
          members: expect.any(Number),
          companyName: expect.stringMatching(/^Org /),
          createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        },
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

  describe('POST /api/courses', () => {
    it('crea el curso en el workspace del header', async () => {
      const title = `Curso ${randomUserData().name}`;

      await request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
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
          .post(coursesPath)
          .set('Authorization', tokens.adminA)
          .set('X-Workspace-Id', data.workspaceA)
          .send({ title });

      await create().expect(201);
      await create().expect(409);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', tokens.adminA)
        .send({ title: 'Curso' })
        .expect(400);
    });

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ title: 'Curso' })
        .expect(403);
    });

    it('responde 403 si el usuario no es miembro del workspace', async () => {
      await request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceB)
        .send({ title: 'Curso' })
        .expect(403);
    });
  });

  describe('GET /api/dashboard/summary', () => {
    it('entrega el resumen del workspace del header al admin', async () => {
      await request(app.getHttpServer())
        .get('/api/dashboard/summary')
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200, {
          activeCourses: 0,
          draftCourses: 0,
          enrolledPeople: 0,
          compliancePercentage: null,
        });
    });

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .get('/api/dashboard/summary')
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(403);
    });

    it('responde 403 si el admin no es miembro del workspace del header', async () => {
      await request(app.getHttpServer())
        .get('/api/dashboard/summary')
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get('/api/dashboard/summary')
        .set('Authorization', tokens.adminA)
        .expect(400);
    });
  });

  describe('GET /api/workspace/context', () => {
    it('entrega el usuario y el workspace del header', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/workspace/context')
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200);

      expect(response.body).toEqual({
        user: { id: data.collaboratorA, name: expect.any(String) },
        workspace: { id: data.workspaceA, name: expect.any(String) },
      });
    });

    it('responde 403 si el usuario no es miembro del workspace', async () => {
      await request(app.getHttpServer())
        .get('/api/workspace/context')
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(403);
    });
  });

  describe('POST /api/workspace/members', () => {
    it('agrega el miembro y registra la auditoría en el workspace del admin', async () => {
      const member = newMember();

      const response = await request(app.getHttpServer())
        .post(membersPath)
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
        .post(membersPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceB)
        .send(newMember())
        .expect(403);
    });

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .post(membersPath)
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .send(newMember())
        .expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .post(membersPath)
        .set('Authorization', tokens.adminA)
        .send(newMember())
        .expect(400);
    });

    it('responde 400 si X-Workspace-Id no es un UUID', async () => {
      await request(app.getHttpServer())
        .post(membersPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', 'no-es-uuid')
        .send(newMember())
        .expect(400);
    });
  });
});
