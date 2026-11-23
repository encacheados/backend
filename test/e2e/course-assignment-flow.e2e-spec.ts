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
describe('Flujo de asignación de cursos (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let adminToken: string;

  const firstDueAt = '2099-06-15T12:00:00.000Z';
  const deadlinesRange = { from: '2099-06-01T00:00:00.000Z', to: '2099-10-01T00:00:00.000Z' };

  const asMember = (method: 'get' | 'post', path: string, token: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', token)
      .set('X-Workspace-Id', data.workspaceA);
  const asAdmin = (method: 'get' | 'post', path: string) => asMember(method, path, adminToken);

  const signup = async () => {
    const account = randomUserData();
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ ...account, password: 'secreto123' })
      .expect(201);
    return { ...account, id: body.id as string, token: `Bearer ${body.accessToken}` };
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
    adminToken = `Bearer ${await app.get(JwtService).signAsync({ sub: data.adminA })}`;
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await app.close();
  });

  it('lleva a un curso desde el registro de personas hasta sus plazos', async () => {
    const instructor = await signup();
    const ana = await signup();
    const bruno = await signup();
    const carla = await signup();
    const toPublicUser = ({ id, name, email, rut }: typeof ana) => ({ id, name, email, rut });
    await request(app.getHttpServer())
      .get('/api/me/workspaces')
      .set('Authorization', ana.token)
      .expect(200, []);
    await asAdmin('get', '/api/workspaces/members/lookup')
      .query({ rut: ana.rut })
      .expect(200, toPublicUser(ana));
    await asMember('get', '/api/me/courses', ana.token).expect(403);

    await asAdmin('post', '/api/workspaces/members')
      .send({ rut: instructor.rut, role: 'instructor' })
      .expect(201);
    for (const { rut } of [ana, bruno, carla]) {
      await asAdmin('post', '/api/workspaces/members').send({ rut }).expect(201);
    }
    const { body: instructors } = await asAdmin('get', '/api/workspaces/members')
      .query({ role: 'instructor', status: 'active' })
      .expect(200);
    expect(instructors.members).toContainEqual({
      ...toPublicUser(instructor),
      role: 'instructor',
      status: 'active',
    });
    const { body: sales } = await asAdmin('post', '/api/teams')
      .send({ name: 'Ventas', membersIds: [ana.id] })
      .expect(201);
    const { body: support } = await asAdmin('post', '/api/teams')
      .send({ name: 'Soporte', membersIds: [ana.id, bruno.id] })
      .expect(201);
    const { body: teams } = await asAdmin('get', '/api/teams').query({ status: 'active' }).expect(200);
    expect(teams.teams).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: sales.id,
          members: [{ id: ana.id, name: ana.name, status: 'active' }],
        }),
      ]),
    );
    const { body: course } = await asAdmin('post', '/api/courses')
      .send({ title: 'Inducción de seguridad', passingScore: 70, maxAttempts: 3 })
      .expect(201);
    await asAdmin('get', '/api/courses')
      .query({ status: 'draft', hasInstructor: false })
      .expect(200, {
        courses: [{ id: course.id, title: course.title, status: 'draft', instructor: null }],
        total: 1,
      });
    await asAdmin('post', '/api/assignments')
      .send({ courseId: course.id, teamId: sales.id, dueAt: firstDueAt })
      .expect(409);
    await asAdmin('post', `/api/courses/${course.id}/instructor`)
      .send({ instructorRut: instructor.rut })
      .expect(201, {
        courseId: course.id,
        instructor: { id: instructor.id, name: instructor.name },
      });
    await asAdmin('post', `/api/courses/${course.id}/instructor`)
      .send({ instructorRut: instructor.rut })
      .expect(409);
    await asMember('get', '/api/me/courses', instructor.token).expect(200, {
      courses: [{ id: course.id, title: course.title, status: 'draft' }],
    });
    const [firstVersion] = await prisma.courseVersion.findMany({ where: { courseId: course.id } });
    await prisma.courseVersion.update({
      where: { id: firstVersion.id },
      data: { status: 'published', publishedAt: new Date() },
    });
    await asAdmin('post', '/api/assignments')
      .send({ courseId: course.id, teamId: sales.id, dueAt: firstDueAt })
      .expect(201, {
        courseId: course.id,
        teamId: sales.id,
        dueAt: firstDueAt,
        createdAssignmentsCount: 1,
        skippedAssignmentsCount: 0,
      });
    await asAdmin('post', '/api/assignments')
      .send({ courseId: course.id, teamId: support.id, dueAt: firstDueAt })
      .expect(201, {
        courseId: course.id,
        teamId: support.id,
        dueAt: firstDueAt,
        createdAssignmentsCount: 1,
        skippedAssignmentsCount: 1,
      });

    await asMember('get', '/api/me/courses', ana.token).expect(200, {
      completed: [],
      inProgress: [
        {
          id: course.id,
          title: course.title,
          status: 'pending',
          dueAt: firstDueAt,
          progressPercentage: 0,
          blockedReason: null,
          teams: [
            { id: support.id, name: 'Soporte' },
            { id: sales.id, name: 'Ventas' },
          ],
        },
      ],
      blocked: [],
    });
    await asMember('get', '/api/me/courses', carla.token).expect(200, {
      completed: [],
      inProgress: [],
      blocked: [],
    });
    const { body: anaAssignments } = await asMember('get', '/api/me/assignments', ana.token).expect(200);
    expect(anaAssignments).toEqual([
      expect.objectContaining({
        courseId: course.id,
        courseVersionId: firstVersion.id,
        status: 'pending',
        dueAt: firstDueAt,
        progressPercentage: 0,
      }),
    ]);
    const { body: deadlines } = await asAdmin('get', '/api/dashboard/deadlines')
      .query(deadlinesRange)
      .expect(200);
    expect(
      deadlines.events.map(({ teamName, dueAt, assignmentCount }: Record<string, unknown>) => ({
        teamName,
        dueAt,
        assignmentCount,
      })),
    ).toEqual([
      { teamName: 'Soporte', dueAt: firstDueAt, assignmentCount: 2 },
      { teamName: 'Ventas', dueAt: firstDueAt, assignmentCount: 1 },
    ]);
  }, 30_000);

  it('agrega un auditor al workspace y lo lista con su rol', async () => {
    const auditor = await signup();

    await asAdmin('post', '/api/workspaces/members')
      .send({ rut: auditor.rut, role: 'auditor' })
      .expect(201);
    const { body } = await asAdmin('get', '/api/workspaces/members')
      .query({ role: 'auditor', status: 'active' })
      .expect(200);
    expect(body.members).toContainEqual({
      id: auditor.id,
      name: auditor.name,
      email: auditor.email,
      rut: auditor.rut,
      role: 'auditor',
      status: 'active',
    });
  });
});
