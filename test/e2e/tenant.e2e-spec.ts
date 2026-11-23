import { randomUUID } from 'node:crypto';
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

  const newMember = () => ({ rut: randomUserData().rut });
  const membersPath = '/api/workspaces/members';
  const contextPath = '/api/workspaces/context';

  const signup = async () => {
    const account = randomUserData();
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ ...account, password: 'secreto123' })
      .expect(201);
    return { account, id: body.id as string, token: `Bearer ${body.accessToken}` };
  };

  const addMember = (rut: string, role?: string) =>
    request(app.getHttpServer())
      .post(membersPath)
      .set('Authorization', tokens.adminA)
      .set('X-Workspace-Id', data.workspaceA)
      .send({ rut, role });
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

  describe('GET /api/me/courses', () => {
    const myCoursesPath = '/api/me/courses';
    const listMyCourses = (token: string, workspaceId = data.workspaceA) =>
      request(app.getHttpServer())
        .get(myCoursesPath)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId);

    const createMember = async (role: 'collaborator' | 'instructor') => {
      const { account, id, token } = await signup();
      await addMember(account.rut, role).expect(201);
      return { id, token };
    };

    const createCourse = (
      status: 'draft' | 'published' | 'retired',
      instructorId?: string,
      workspaceId = data.workspaceA,
    ) =>
      prisma.course.create({
        data: {
          title: `Curso ${randomUserData().name}`,
          workspaceId,
          instructorId,
          versions: { create: { status } },
        },
        select: { id: true, title: true, versions: { select: { id: true } } },
      });

    const assign = (
      userId: string,
      courseVersionId: string,
      status: 'pending' | 'in_progress' | 'completed' | 'expired',
    ) =>
      prisma.courseAssignment.create({
        data: {
          workspaceId: data.workspaceA,
          userId,
          courseVersionId,
          assignedBy: data.adminA,
          status,
        },
      });

    const createTeamWith = async (userId: string) => {
      const team = await prisma.team.create({
        data: { name: `Equipo ${randomUserData().name}`, workspaceId: data.workspaceA },
        select: { id: true, name: true },
      });
      await prisma.teamUser.create({
        data: { teamId: team.id, userId, workspaceId: data.workspaceA },
      });
      return team;
    };

    const giveCourse = (teamId: string, courseVersionId: string, dueAt: Date | null = null) =>
      prisma.teamCourse.create({
        data: {
          workspaceId: data.workspaceA,
          teamId,
          courseVersionId,
          assignedBy: data.adminA,
          assignedAt: new Date(Date.now() - 30 * 86_400_000),
          dueAt,
        },
      });

    const emptyGroups = { completed: [], inProgress: [], blocked: [] };
    const titlesOf = (courses: { title: string }[]) => courses.map(({ title }) => title).sort();

    afterAll(async () => {
      const inWorkspace = { workspaceId: data.workspaceA };
      await prisma.evaluationAttempt.deleteMany({ where: { assignment: inWorkspace } });
      await prisma.courseAssignment.deleteMany({ where: inWorkspace });
      await prisma.teamCourse.deleteMany({ where: inWorkspace });
      await prisma.courseVersion.deleteMany({ where: { course: inWorkspace } });
      await prisma.course.deleteMany({ where: inWorkspace });
    });

    it('entrega solo los cursos del workspace del header', async () => {
      const instructor = await createMember('instructor');
      await prisma.userWorkspace.create({
        data: { userId: instructor.id, workspaceId: data.workspaceB, role: 'instructor' },
      });
      const courseA = await createCourse('draft', instructor.id);
      const courseB = await createCourse('published', instructor.id, data.workspaceB);

      await listMyCourses(instructor.token).expect(200, {
        courses: [{ id: courseA.id, title: courseA.title, status: 'draft' }],
      });
      await listMyCourses(instructor.token, data.workspaceB).expect(200, {
        courses: [{ id: courseB.id, title: courseB.title, status: 'published' }],
      });
    });

    it('entrega al instructor solo los cursos donde es instructor', async () => {
      const instructor = await createMember('instructor');
      const other = await createMember('instructor');
      const own = await createCourse('draft', instructor.id);
      await createCourse('published', other.id);
      await createCourse('published');

      await listMyCourses(instructor.token).expect(200, {
        courses: [{ id: own.id, title: own.title, status: 'draft' }],
      });
    });

    it('no entrega al instructor los cursos que tenga asignados', async () => {
      const instructor = await createMember('instructor');
      const course = await createCourse('published');
      await assign(instructor.id, course.versions[0].id, 'pending');

      await listMyCourses(instructor.token).expect(200, { courses: [] });
    });

    it('agrupa los cursos del colaborador por estado según sus equipos', async () => {
      const collaborator = await createMember('collaborator');
      const team = await createTeamWith(collaborator.id);
      const completed = await createCourse('published');
      const pending = await createCourse('published');
      const pastDue = await createCourse('published');
      const exhausted = await prisma.course.create({
        data: {
          title: `Curso ${randomUserData().name}`,
          workspaceId: data.workspaceA,
          versions: { create: { status: 'published', maxAttempts: 1 } },
        },
        select: { id: true, title: true, versions: { select: { id: true } } },
      });
      await giveCourse(team.id, completed.versions[0].id);
      await giveCourse(team.id, pending.versions[0].id, new Date(Date.now() + 86_400_000));
      await giveCourse(team.id, pastDue.versions[0].id, new Date(Date.now() - 86_400_000));
      await giveCourse(team.id, exhausted.versions[0].id);
      await assign(collaborator.id, completed.versions[0].id, 'completed');
      await assign(collaborator.id, pending.versions[0].id, 'pending');
      await assign(collaborator.id, pastDue.versions[0].id, 'in_progress');
      const attempted = await assign(collaborator.id, exhausted.versions[0].id, 'in_progress');
      const at = new Date();
      await prisma.evaluationAttempt.create({
        data: {
          assignmentId: attempted.id,
          startedAt: at,
          submittedAt: at,
          score: 10,
          passed: false,
        },
      });

      const { body } = await listMyCourses(collaborator.token).expect(200);

      expect(titlesOf(body.completed)).toEqual([completed.title]);
      expect(titlesOf(body.inProgress)).toEqual([pending.title]);
      expect(titlesOf(body.blocked)).toEqual([exhausted.title, pastDue.title].sort());
      expect(body.inProgress[0]).toEqual({
        id: pending.id,
        title: pending.title,
        status: 'pending',
        dueAt: expect.any(String),
        progressPercentage: 0,
        blockedReason: null,
        teams: [team],
      });
    });

    it('no entrega cursos sin un equipo activo que los tenga', async () => {
      const collaborator = await createMember('collaborator');
      const team = await createTeamWith(collaborator.id);
      const left = await createCourse('published');
      const noTeam = await createCourse('published');
      await giveCourse(team.id, left.versions[0].id);
      await assign(collaborator.id, left.versions[0].id, 'in_progress');
      await assign(collaborator.id, noTeam.versions[0].id, 'pending');
      await prisma.teamUser.updateMany({
        where: { teamId: team.id, userId: collaborator.id },
        data: { leftAt: new Date() },
      });

      await listMyCourses(collaborator.token).expect(200, emptyGroups);
    });

    it('usa el plazo más lejano y lista los equipos que dan acceso', async () => {
      const collaborator = await createMember('collaborator');
      const first = await createTeamWith(collaborator.id);
      const second = await createTeamWith(collaborator.id);
      const course = await createCourse('published');
      const near = new Date(Date.now() - 86_400_000);
      const far = new Date(Date.now() + 10 * 86_400_000);
      await giveCourse(first.id, course.versions[0].id, near);
      await giveCourse(second.id, course.versions[0].id, far);
      await assign(collaborator.id, course.versions[0].id, 'in_progress');

      const { body } = await listMyCourses(collaborator.token).expect(200);

      expect(body.blocked).toEqual([]);
      expect(body.inProgress).toEqual([
        expect.objectContaining({
          id: course.id,
          dueAt: far.toISOString(),
          teams: expect.arrayContaining([first, second]),
        }),
      ]);
    });

    it('no entrega al colaborador los cursos donde figura como instructor', async () => {
      const collaborator = await createMember('collaborator');
      await createCourse('published', collaborator.id);

      await listMyCourses(collaborator.token).expect(200, emptyGroups);
    });

    it('responde 403 a un administrador', async () => {
      await listMyCourses(tokens.adminA).expect(403);
    });

    it('responde 403 si el usuario no es miembro del workspace del header', async () => {
      const instructor = await createMember('instructor');

      await listMyCourses(instructor.token, data.workspaceB).expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get(myCoursesPath)
        .set('Authorization', tokens.collaboratorA)
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .get(myCoursesPath)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(401);
    });
  });

  describe('POST /api/courses', () => {
    const newCourse =() => ({ title: `Curso ${randomUserData().name}`, passingScore: 70 });
    const createCourse = (course: object) =>
      request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send(course);

    it('crea el curso en el workspace del header', async () => {
      const course = newCourse();

      const { body } = await createCourse(course).expect(201);

      const stored = await prisma.course.findFirstOrThrow({
        where: { title: course.title, workspaceId: data.workspaceA },
      });
      expect(body).toEqual({ id: stored.id, title: course.title });
    });

    it('crea una única versión 1 vacía en borrador sin máximo de intentos', async () => {
      const { body } = await createCourse({ ...newCourse(), passingScore: 62.5 }).expect(201);

      const versions = await prisma.courseVersion.findMany({
        where: { courseId: body.id },
        include: { _count: { select: { modules: true, questions: true } } },
      });
      expect(versions).toHaveLength(1);
      expect(versions[0]).toMatchObject({
        versionNumber: 1,
        status: 'draft',
        maxAttempts: null,
        publishedAt: null,
        _count: { modules: 0, questions: 0 },
      });
      expect(Number(versions[0].passingScore)).toBe(62.5);
    });

    it('guarda el máximo de intentos en la versión', async () => {
      const { body } = await createCourse({ ...newCourse(), maxAttempts: 3 }).expect(201);

      await expect(
        prisma.courseVersion.findFirstOrThrow({ where: { courseId: body.id } }),
      ).resolves.toMatchObject({ maxAttempts: 3 });
    });

    it('registra la auditoría del curso y de la versión con el admin como autor', async () => {
      const course = newCourse();

      const { body } = await createCourse(course).expect(201);

      const events = await prisma.auditEvent.findMany({
        where: { entityId: body.id, workspaceId: data.workspaceA },
      });
      expect(events.map(({ description }) => description).sort()).toEqual([
        `Curso "${course.title}" creado`,
        `Versión 1 del curso "${course.title}" creada en borrador`,
      ]);
      expect(events.every(({ authorUserId }) => authorUserId === data.adminA)).toBe(true);
    });

    it('cuenta el curso nuevo como borrador en el resumen del dashboard', async () => {
      const summary = () =>
        request(app.getHttpServer())
          .get('/api/dashboard/summary')
          .set('Authorization', tokens.adminA)
          .set('X-Workspace-Id', data.workspaceA)
          .expect(200);
      const before = await summary();

      await createCourse(newCourse()).expect(201);

      const after = await summary();
      expect(after.body.draftCourses).toBe(before.body.draftCourses + 1);
      expect(after.body.activeCourses).toBe(before.body.activeCourses);
    });

    it('responde 409 sin crear otra versión ni auditoría si el título ya existe', async () => {
      const course = newCourse();

      const { body } = await createCourse(course).expect(201);
      await createCourse(course).expect(409);

      await expect(prisma.courseVersion.count({ where: { courseId: body.id } })).resolves.toBe(1);
      await expect(
        prisma.auditEvent.count({ where: { entityId: body.id, workspaceId: data.workspaceA } }),
      ).resolves.toBe(2);
    });

    it('responde 400 sin crear el curso si falta passingScore', async () => {
      const { title } = newCourse();

      await createCourse({ title }).expect(400);

      await expect(prisma.course.count({ where: { title } })).resolves.toBe(0);
    });

    it.each([
      { passingScore: -1 },
      { passingScore: 101 },
      { passingScore: 70.123 },
      { passingScore: '70' },
      { maxAttempts: 0 },
      { maxAttempts: 1.5 },
    ])('responde 400 con %j', async (invalid) => {
      await createCourse({ ...newCourse(), ...invalid }).expect(400);
    });

    it.each([0, 100])('acepta passingScore %d', async (passingScore) => {
      await createCourse({ ...newCourse(), passingScore }).expect(201);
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

  describe('POST /api/courses/:courseId/instructor', () => {
    const postInstructor = (
      courseId: string,
      body: object,
      token = tokens.adminA,
      workspaceId = data.workspaceA,
    ) =>
      request(app.getHttpServer())
        .post(`${coursesPath}/${courseId}/instructor`)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId)
        .send(body);

    const createCourse = async (token = tokens.adminA, workspaceId = data.workspaceA) => {
      const { body } = await request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId)
        .send({ title: `Curso ${randomUserData().name}`, passingScore: 70 })
        .expect(201);
      return body as { id: string; title: string };
    };

    const createMember = async (role: 'collaborator' | 'instructor') => {
      const { account, id } = await signup();
      await addMember(account.rut, role).expect(201);
      return { account, id };
    };

    const findInstructorId = async (courseId: string) => {
      const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId } });
      return course.instructorId;
    };

    it('asigna al instructor y responde con el curso y sus datos', async () => {
      const course = await createCourse();
      const { account, id } = await createMember('instructor');

      await postInstructor(course.id, { instructorRut: account.rut }).expect(201, {
        courseId: course.id,
        instructor: { id, name: account.name },
      });

      expect(await findInstructorId(course.id)).toBe(id);
    });

    it('registra el evento de auditoría con el administrador como autor', async () => {
      const course = await createCourse();
      const { account } = await createMember('instructor');

      await postInstructor(course.id, { instructorRut: account.rut }).expect(201);

      await expect(
        prisma.auditEvent.findFirst({
          where: {
            entityId: course.id,
            description: `Usuario ${account.email} asignado como instructor del curso "${course.title}"`,
          },
        }),
      ).resolves.toMatchObject({
        workspaceId: data.workspaceA,
        authorUserId: data.adminA,
        entityType: 'course',
      });
    });

    it('hace visible el curso en GET /api/me/courses del instructor', async () => {
      const course = await createCourse();
      const { account, id } = await createMember('instructor');

      await postInstructor(course.id, { instructorRut: account.rut }).expect(201);

      await request(app.getHttpServer())
        .get('/api/me/courses')
        .set('Authorization', `Bearer ${await app.get(JwtService).signAsync({ sub: id })}`)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200, {
          courses: [{ id: course.id, title: course.title, status: 'draft' }],
        });
    });

    it('responde 409 si el curso ya tiene instructor y conserva el original', async () => {
      const course = await createCourse();
      const first = await createMember('instructor');
      const second = await createMember('instructor');
      await postInstructor(course.id, { instructorRut: first.account.rut }).expect(201);

      await postInstructor(course.id, { instructorRut: second.account.rut }).expect(409);

      expect(await findInstructorId(course.id)).toBe(first.id);
    });

    it('acepta una sola de dos asignaciones simultáneas', async () => {
      const course = await createCourse();
      const first = await createMember('instructor');
      const second = await createMember('instructor');

      const responses = await Promise.all(
        [first, second].map(({ account }) =>
          postInstructor(course.id, { instructorRut: account.rut }),
        ),
      );

      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      await expect(
        prisma.auditEvent.count({
          where: { entityId: course.id, description: { contains: 'asignado como instructor' } },
        }),
      ).resolves.toBe(1);
    });

    it('responde 404 si el curso no existe', async () => {
      const { account } = await createMember('instructor');

      await postInstructor(randomUUID(), { instructorRut: account.rut }).expect(404);
    });

    it('responde 404 si el curso es de otro workspace', async () => {
      const course = await createCourse(tokens.adminB, data.workspaceB);
      const { account } = await createMember('instructor');

      await postInstructor(course.id, { instructorRut: account.rut }).expect(404);

      expect(await findInstructorId(course.id)).toBeNull();
    });

    it('responde 404 si no hay una cuenta con ese rut', async () => {
      const course = await createCourse();

      await postInstructor(course.id, { instructorRut: randomUserData().rut }).expect(404);
    });

    it('responde 403 si la persona no pertenece al workspace', async () => {
      const course = await createCourse();
      const { account } = await signup();

      await postInstructor(course.id, { instructorRut: account.rut }).expect(403);
    });

    it('responde 403 si la persona no tiene rol de instructor', async () => {
      const course = await createCourse();
      const { account } = await createMember('collaborator');

      await postInstructor(course.id, { instructorRut: account.rut }).expect(403);
    });

    it('responde 403 si el instructor está inactivo', async () => {
      const course = await createCourse();
      const { account, id } = await createMember('instructor');
      await prisma.userWorkspace.update({
        where: { userId_workspaceId: { userId: id, workspaceId: data.workspaceA } },
        data: { status: 'inactive', deactivatedAt: new Date() },
      });

      await postInstructor(course.id, { instructorRut: account.rut }).expect(403);

      expect(await findInstructorId(course.id)).toBeNull();
    });

    it('responde 400 si el id del curso no es un UUID', async () => {
      await postInstructor('no-es-uuid', { instructorRut: randomUserData().rut }).expect(400);
    });

    it('responde 400 si el rut es inválido', async () => {
      const course = await createCourse();

      await postInstructor(course.id, { instructorRut: '12345678-0' }).expect(400);
    });

    it('responde 400 si el body trae campos desconocidos', async () => {
      const course = await createCourse();

      await postInstructor(course.id, {
        instructorRut: randomUserData().rut,
        extra: true,
      }).expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      const course = await createCourse();
      const { account } = await createMember('instructor');

      await postInstructor(course.id, { instructorRut: account.rut }, tokens.collaboratorA).expect(
        403,
      );
    });

    it('responde 403 si el administrador no es miembro del workspace del header', async () => {
      const course = await createCourse();
      const { account } = await createMember('instructor');

      await postInstructor(
        course.id,
        { instructorRut: account.rut },
        tokens.adminB,
      ).expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .post(`${coursesPath}/${randomUUID()}/instructor`)
        .set('Authorization', tokens.adminA)
        .send({ instructorRut: randomUserData().rut })
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .post(`${coursesPath}/${randomUUID()}/instructor`)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ instructorRut: randomUserData().rut })
        .expect(401);
    });
  });

  describe('DELETE /api/courses/:courseId/instructor', () => {
    const removeInstructor = (courseId: string, token = tokens.adminA) =>
      request(app.getHttpServer())
        .delete(`${coursesPath}/${courseId}/instructor`)
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA);

    const courseWithInstructor = async () => {
      const { body: course } = await request(app.getHttpServer())
        .post(coursesPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ title: `Curso ${randomUserData().name}`, passingScore: 70 })
        .expect(201);
      const { account, id, token } = await signup();
      await addMember(account.rut, 'instructor').expect(201);
      await request(app.getHttpServer())
        .post(`${coursesPath}/${course.id}/instructor`)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ instructorRut: account.rut })
        .expect(201);
      return { courseId: course.id as string, instructor: { account, id, token } };
    };

    it('deja el curso sin instructor y registra el evento', async () => {
      const { courseId, instructor } = await courseWithInstructor();

      await removeInstructor(courseId).expect(204);

      await expect(prisma.course.findUnique({ where: { id: courseId } })).resolves.toMatchObject({
        instructorId: null,
      });
      await expect(
        prisma.auditEvent.findFirst({
          where: { entityId: courseId, description: { contains: 'quitado como instructor' } },
        }),
      ).resolves.toMatchObject({
        authorUserId: data.adminA,
        description: expect.stringContaining(instructor.account.email),
      });
    });

    it('mantiene la membresía del instructor y le quita el curso', async () => {
      const { courseId, instructor } = await courseWithInstructor();

      await removeInstructor(courseId).expect(204);

      await expect(
        prisma.userWorkspace.findUnique({
          where: { userId_workspaceId: { userId: instructor.id, workspaceId: data.workspaceA } },
        }),
      ).resolves.toMatchObject({ role: 'instructor', status: 'active' });
      await request(app.getHttpServer())
        .get('/api/me/courses')
        .set('Authorization', instructor.token)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200, { courses: [] });
      await request(app.getHttpServer())
        .patch(`${coursesPath}/${courseId}`)
        .set('Authorization', instructor.token)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ name: 'Otro nombre' })
        .expect(403);
    });

    it('permite asignar de nuevo un instructor al curso', async () => {
      const { courseId, instructor } = await courseWithInstructor();
      await removeInstructor(courseId).expect(204);

      await request(app.getHttpServer())
        .post(`${coursesPath}/${courseId}/instructor`)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ instructorRut: instructor.account.rut })
        .expect(201);
    });

    it('responde 409 si el curso no tiene instructor', async () => {
      const { courseId } = await courseWithInstructor();
      await removeInstructor(courseId).expect(204);

      await removeInstructor(courseId).expect(409);
    });

    it('responde 404 si el curso no existe', async () => {
      await removeInstructor(randomUUID()).expect(404);
    });

    it('responde 404 sin cambios si el curso es de otro workspace', async () => {
      const { courseId, instructor } = await courseWithInstructor();

      await request(app.getHttpServer())
        .delete(`${coursesPath}/${courseId}/instructor`)
        .set('Authorization', tokens.adminB)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(404);

      await expect(prisma.course.findUnique({ where: { id: courseId } })).resolves.toMatchObject({
        instructorId: instructor.id,
      });
    });

    it('responde 400 si el id no es un UUID', async () => {
      await removeInstructor('no-es-uuid').expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      const { courseId, instructor } = await courseWithInstructor();

      await removeInstructor(courseId, tokens.collaboratorA).expect(403);
      await removeInstructor(courseId, instructor.token).expect(403);
    });
  });

  describe('GET /api/courses', () => {
    type VersionStatus = 'draft' | 'published' | 'retired';

    const listCourses = (query: object = {}, token = tokens.adminA, workspaceId = data.workspaceA) =>
      request(app.getHttpServer())
        .get(coursesPath)
        .query(query)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId);

    const createCourse = (
      title: string,
      statuses: VersionStatus[],
      instructorId?: string,
      workspaceId = data.workspaceA,
    ) =>
      prisma.course.create({
        data: {
          title,
          workspaceId,
          instructorId,
          versions: { create: statuses.map((status) => ({ status })) },
        },
        select: { id: true, title: true },
      });

    const createInstructor = async () => {
      const { account, id } = await signup();
      await addMember(account.rut, 'instructor').expect(201);
      return { account, id };
    };

    const titles = (body: { courses: { title: string }[] }) =>
      body.courses.map(({ title }) => title);

    const clearCourses = async () => {
      const inWorkspace = { workspaceId: data.workspaceA };
      await prisma.teamCourse.deleteMany({ where: inWorkspace });
      await prisma.courseVersion.deleteMany({ where: { course: inWorkspace } });
      await prisma.course.deleteMany({ where: inWorkspace });
    };

    beforeEach(clearCourses);
    afterAll(clearCourses);

    it('entrega todos los cursos del workspace ordenados por título y con el total', async () => {
      const { account, id } = await createInstructor();
      const second = await createCourse('B curso', ['draft']);
      const first = await createCourse('A curso', ['published'], id);

      await listCourses().expect(200, {
        courses: [
          {
            id: first.id,
            title: first.title,
            status: 'published',
            instructor: { id, name: account.name, status: 'active' },
          },
          { id: second.id, title: second.title, status: 'draft', instructor: null },
        ],
        total: 2,
      });
    });

    it('sigue mostrando al instructor inactivo y su estado', async () => {
      const { id } = await createInstructor();
      await createCourse('Curso', ['draft'], id);
      await prisma.userWorkspace.update({
        where: { userId_workspaceId: { userId: id, workspaceId: data.workspaceA } },
        data: { status: 'inactive', deactivatedAt: new Date() },
      });

      const { body } = await listCourses({ hasInstructor: true }).expect(200);

      expect(body.courses[0].instructor).toMatchObject({ id, status: 'inactive' });
    });

    it('no entrega cursos de otro workspace', async () => {
      await createCourse('Ajeno', ['draft'], undefined, data.workspaceB);

      await listCourses().expect(200, { courses: [], total: 0 });
    });

    describe('filtro por estado', () => {
      beforeEach(async () => {
        await createCourse('publicado', ['published']);
        await createCourse('publicado con borrador', ['retired', 'published', 'draft']);
        await createCourse('borrador', ['draft']);
        await createCourse('borrador con retirada', ['retired', 'draft']);
        await createCourse('retirado', ['retired', 'retired']);
      });

      it.each([
        ['published', ['publicado', 'publicado con borrador']],
        ['draft', ['borrador', 'borrador con retirada']],
        ['retired', ['retirado']],
      ])('con %s entrega solo los cursos con ese estado efectivo', async (status, expected) => {
        const { body } = await listCourses({ status }).expect(200);

        expect(titles(body)).toEqual(expected);
        expect(body.total).toBe(expected.length);
        expect(body.courses.every((course: { status: string }) => course.status === status)).toBe(
          true,
        );
      });

      it('sin status entrega los cursos de todos los estados', async () => {
        const { body } = await listCourses().expect(200);

        expect(body.total).toBe(5);
      });
    });

    describe('filtro por instructor', () => {
      beforeEach(async () => {
        const { id } = await createInstructor();
        await createCourse('con instructor', ['draft'], id);
        await createCourse('publicado con instructor', ['published'], id);
        await createCourse('sin instructor', ['draft']);
      });

      it('con true entrega solo los cursos con instructor', async () => {
        const { body } = await listCourses({ hasInstructor: 'true' }).expect(200);

        expect(titles(body)).toEqual(['con instructor', 'publicado con instructor']);
      });

      it('con false entrega solo los cursos sin instructor', async () => {
        const { body } = await listCourses({ hasInstructor: 'false' }).expect(200);

        expect(titles(body)).toEqual(['sin instructor']);
      });

      it('combina el filtro con el estado', async () => {
        const { body } = await listCourses({ hasInstructor: 'true', status: 'draft' }).expect(200);

        expect(titles(body)).toEqual(['con instructor']);
        expect(body.total).toBe(1);
      });
    });

    it('pagina el resultado y mantiene el total de los filtros', async () => {
      await createCourse('A', ['draft']);
      await createCourse('B', ['draft']);
      await createCourse('C', ['draft']);
      await createCourse('D', ['published']);

      const { body } = await listCourses({ status: 'draft', skip: 1, take: 1 }).expect(200);

      expect(titles(body)).toEqual(['B']);
      expect(body.total).toBe(3);
    });

    it.each([
      ['status', { status: 'active' }],
      ['hasInstructor', { hasInstructor: '1' }],
      ['skip', { skip: -1 }],
      ['take', { take: 101 }],
      ['un parámetro desconocido', { active: 'true' }],
    ])('responde 400 si %s es inválido', async (_field, query) => {
      await listCourses(query).expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      await listCourses({}, tokens.collaboratorA).expect(403);
    });

    it('responde 403 si el administrador no es miembro del workspace del header', async () => {
      await listCourses({}, tokens.adminB).expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get(coursesPath)
        .set('Authorization', tokens.adminA)
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .get(coursesPath)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(401);
    });
  });

  describe('POST /api/assignments', () => {
    const assignmentsPath = '/api/assignments';
    const postAssignment = (body: object, token = tokens.adminA, workspaceId = data.workspaceA) =>
      request(app.getHttpServer())
        .post(assignmentsPath)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId)
        .send(body);

    const createCourse = (status: 'draft' | 'published', workspaceId = data.workspaceA) =>
      prisma.course.create({
        data: {
          title: `Curso ${randomUserData().name}`,
          workspaceId,
          versions: { create: { status } },
        },
        select: { id: true, title: true, versions: { select: { id: true } } },
      });

    const createCollaborator = async (role: 'collaborator' | 'instructor' = 'collaborator') => {
      const { account, id } = await signup();
      await addMember(account.rut, role).expect(201);
      return id;
    };

    const createTeam = async (memberIds: string[]) => {
      const team = await prisma.team.create({
        data: { name: `Equipo ${randomUserData().name}`, workspaceId: data.workspaceA },
        select: { id: true, name: true },
      });
      await prisma.teamUser.createMany({
        data: memberIds.map((userId) => ({
          teamId: team.id,
          userId,
          workspaceId: data.workspaceA,
        })),
      });
      return team;
    };

    const findAssignments = (userId: string, courseId: string) =>
      prisma.courseAssignment.findMany({
        where: { userId, courseVersion: { courseId } },
        orderBy: { assignedAt: 'asc' },
      });

    afterAll(async () => {
      const inWorkspace = { workspaceId: data.workspaceA };
      await prisma.moduleProgress.deleteMany({ where: { assignment: inWorkspace } });
      await prisma.module.deleteMany({ where: { courseVersion: { course: inWorkspace } } });
      await prisma.courseAssignment.deleteMany({ where: inWorkspace });
      await prisma.teamCourse.deleteMany({ where: inWorkspace });
      await prisma.courseVersion.deleteMany({ where: { course: inWorkspace } });
      await prisma.course.deleteMany({ where: inWorkspace });
    });

    it('asigna la versión publicada a los miembros del equipo y responde los conteos', async () => {
      const course = await createCourse('published');
      const memberIds = [await createCollaborator(), await createCollaborator()];
      const team = await createTeam(memberIds);

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(201, {
        courseId: course.id,
        teamId: team.id,
        dueAt: null,
        createdAssignmentsCount: 2,
        skippedAssignmentsCount: 0,
      });

      const [assignment] = await findAssignments(memberIds[0], course.id);
      expect(assignment).toMatchObject({
        workspaceId: data.workspaceA,
        courseVersionId: course.versions[0].id,
        assignedBy: data.adminA,
        status: 'pending',
      });
    });

    it('guarda el plazo y lo responde en UTC', async () => {
      const course = await createCourse('published');
      const memberId = await createCollaborator();
      const team = await createTeam([memberId]);

      const { body } = await postAssignment({
        courseId: course.id,
        teamId: team.id,
        dueAt: '2099-12-01T09:00:00-03:00',
      }).expect(201);

      expect(body.dueAt).toBe('2099-12-01T12:00:00.000Z');
      await expect(
        prisma.teamCourse.findFirstOrThrow({ where: { teamId: team.id }, select: { dueAt: true } }),
      ).resolves.toEqual({ dueAt: new Date('2099-12-01T12:00:00.000Z') });
    });

    it('registra el evento de auditoría con la cantidad creada', async () => {
      const course = await createCourse('published');
      const team = await createTeam([await createCollaborator()]);

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);

      await expect(
        prisma.auditEvent.findFirst({
          where: {
            entityId: course.id,
            description: `Curso "${course.title}" asignado al equipo "${team.name}" (1 miembros nuevos)`,
          },
        }),
      ).resolves.toMatchObject({ authorUserId: data.adminA, entityType: 'course' });
    });

    it('omite a quien ya tiene la versión por otro equipo', async () => {
      const course = await createCourse('published');
      const shared = await createCollaborator();
      const others = [await createCollaborator(), await createCollaborator()];
      const firstTeam = await createTeam([shared]);
      const secondTeam = await createTeam([shared, ...others]);
      await postAssignment({ courseId: course.id, teamId: firstTeam.id }).expect(201);

      const { body } = await postAssignment({ courseId: course.id, teamId: secondTeam.id }).expect(
        201,
      );

      expect(body).toMatchObject({ createdAssignmentsCount: 2, skippedAssignmentsCount: 1 });
      expect(await findAssignments(shared, course.id)).toHaveLength(1);
    });

    it('responde 409 sin auditar si todos los miembros ya tienen el curso del equipo', async () => {
      const course = await createCourse('published');
      const team = await createTeam([await createCollaborator()]);
      await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(409);

      await expect(
        prisma.auditEvent.count({
          where: { entityId: course.id, description: { contains: 'asignado al equipo' } },
        }),
      ).resolves.toBe(1);
    });

    it.each(['pending', 'in_progress', 'completed', 'expired'] as const)(
      'no toca a quien tiene la misma versión en estado %s',
      async (status) => {
        const course = await createCourse('published');
        const memberId = await createCollaborator();
        const team = await createTeam([memberId]);
        await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);
        await prisma.courseAssignment.updateMany({
          where: { userId: memberId, courseVersionId: course.versions[0].id },
          data: { status },
        });

        await postAssignment({ courseId: course.id, teamId: team.id }).expect(409);

        const assignments = await findAssignments(memberId, course.id);
        expect(assignments.map((assignment) => assignment.status)).toEqual([status]);
      },
    );

    it('registra el curso en el equipo con su plazo', async () => {
      const course = await createCourse('published');
      const team = await createTeam([await createCollaborator()]);

      await postAssignment({
        courseId: course.id,
        teamId: team.id,
        dueAt: '2099-12-01T09:00:00-03:00',
      }).expect(201);

      await expect(
        prisma.teamCourse.findMany({
          where: { teamId: team.id },
          select: { courseVersionId: true, dueAt: true, assignedBy: true },
        }),
      ).resolves.toEqual([
        {
          courseVersionId: course.versions[0].id,
          dueAt: new Date('2099-12-01T12:00:00.000Z'),
          assignedBy: data.adminA,
        },
      ]);
    });

    it('asigna a un miembro nuevo con el plazo que ya tiene el equipo', async () => {
      const course = await createCourse('published');
      const team = await createTeam([await createCollaborator()]);
      await postAssignment({
        courseId: course.id,
        teamId: team.id,
        dueAt: '2099-12-01T12:00:00.000Z',
      }).expect(201);
      const newcomer = await createCollaborator();
      await prisma.teamUser.create({
        data: { teamId: team.id, userId: newcomer, workspaceId: data.workspaceA },
      });

      const { body } = await postAssignment({
        courseId: course.id,
        teamId: team.id,
        dueAt: '2099-01-01T12:00:00.000Z',
      }).expect(201);

      expect(body).toMatchObject({
        dueAt: '2099-12-01T12:00:00.000Z',
        createdAssignmentsCount: 1,
        skippedAssignmentsCount: 1,
      });
      await expect(findAssignments(newcomer, course.id)).resolves.toHaveLength(1);
      await expect(prisma.teamCourse.count({ where: { teamId: team.id } })).resolves.toBe(1);
    });

    it('responde 400 si el plazo del equipo vence en menos de 24 horas', async () => {
      const course = await createCourse('published');
      const team = await createTeam([await createCollaborator()]);
      await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);
      await prisma.teamCourse.updateMany({
        where: { teamId: team.id },
        data: { dueAt: new Date(Date.now() + 3_600_000) },
      });
      await prisma.teamUser.create({
        data: { teamId: team.id, userId: await createCollaborator(), workspaceId: data.workspaceA },
      });

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(400);
    });

    it('responde 400 si el plazo recibido vence en menos de 24 horas', async () => {
      const course = await createCourse('published');
      const team = await createTeam([await createCollaborator()]);

      await postAssignment({
        courseId: course.id,
        teamId: team.id,
        dueAt: new Date(Date.now() + 3_600_000).toISOString(),
      }).expect(400);
    });

    it('solo asigna a colaboradores activos que siguen en el equipo', async () => {
      const course = await createCourse('published');
      const active = await createCollaborator();
      const inactive = await createCollaborator();
      const former = await createCollaborator();
      const instructor = await createCollaborator('instructor');
      const team = await createTeam([active, inactive, former, instructor]);
      await prisma.userWorkspace.update({
        where: { userId_workspaceId: { userId: inactive, workspaceId: data.workspaceA } },
        data: { status: 'inactive', deactivatedAt: new Date() },
      });
      await prisma.teamUser.updateMany({
        where: { teamId: team.id, userId: former },
        data: { leftAt: new Date() },
      });

      const { body } = await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);

      expect(body).toMatchObject({ createdAssignmentsCount: 1, skippedAssignmentsCount: 0 });
      await expect(
        prisma.courseAssignment.findMany({
          where: { courseVersionId: course.versions[0].id },
          select: { userId: true },
        }),
      ).resolves.toEqual([{ userId: active }]);
    });

    it('hace visible el curso en GET /api/me/courses del colaborador', async () => {
      const course = await createCourse('published');
      const { account, id, token } = await signup();
      await addMember(account.rut).expect(201);
      const team = await createTeam([id]);

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);

      await request(app.getHttpServer())
        .get('/api/me/courses')
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200, {
          completed: [],
          inProgress: [
            {
              id: course.id,
              title: course.title,
              status: 'pending',
              dueAt: null,
              progressPercentage: 0,
              blockedReason: null,
              teams: [{ id: team.id, name: team.name }],
            },
          ],
          blocked: [],
        });
    });

    it('responde 400 si el equipo no tiene colaboradores activos', async () => {
      const course = await createCourse('published');
      const team = await createTeam([]);

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(400);
    });

    it('responde 409 si el curso no tiene versión publicada', async () => {
      const course = await createCourse('draft');
      const team = await createTeam([await createCollaborator()]);

      await postAssignment({ courseId: course.id, teamId: team.id }).expect(409);
    });

    it('responde 404 si el curso no existe', async () => {
      await postAssignment({ courseId: randomUUID(), teamId: data.teamA }).expect(404);
    });

    it('responde 404 si el curso es de otro workspace', async () => {
      const course = await createCourse('published', data.workspaceB);

      await postAssignment({ courseId: course.id, teamId: data.teamA }).expect(404);
    });

    it('responde 404 si el equipo no existe', async () => {
      const course = await createCourse('published');

      await postAssignment({ courseId: course.id, teamId: randomUUID() }).expect(404);
    });

    describe('GET /api/assignments/assignable-teams', () => {
      const listAssignable = (token = tokens.adminA) =>
        request(app.getHttpServer())
          .get(`${assignmentsPath}/assignable-teams`)
          .set('Authorization', token)
          .set('X-Workspace-Id', data.workspaceA);

      const addNewcomer = async (teamId: string) =>
        prisma.teamUser.create({
          data: { teamId, userId: await createCollaborator(), workspaceId: data.workspaceA },
        });

      it('entrega cada curso publicado con los equipos sin el curso', async () => {
        const course = await createCourse('published');
        const draft = await createCourse('draft');
        const team = await createTeam([await createCollaborator()]);

        const { body } = await listAssignable().expect(200);

        expect(body[course.id]).toEqual(
          expect.arrayContaining([
            {
              teamId: team.id,
              name: team.name,
              pendingMembersCount: 1,
              hasCourse: false,
              dueAt: null,
            },
          ]),
        );
        expect(body).not.toHaveProperty(draft.id);
      });

      it('saca al equipo ya asignado y lo vuelve a mostrar si llega alguien', async () => {
        const course = await createCourse('published');
        const team = await createTeam([await createCollaborator()]);
        await postAssignment({
          courseId: course.id,
          teamId: team.id,
          dueAt: '2099-12-01T12:00:00.000Z',
        }).expect(201);

        const before = await listAssignable().expect(200);
        expect(before.body[course.id]).not.toContainEqual(
          expect.objectContaining({ teamId: team.id }),
        );

        await addNewcomer(team.id);
        const after = await listAssignable().expect(200);
        expect(after.body[course.id]).toContainEqual({
          teamId: team.id,
          name: team.name,
          pendingMembersCount: 1,
          hasCourse: true,
          dueAt: '2099-12-01T12:00:00.000Z',
        });
      });

      it('no muestra un equipo con el curso cuyo plazo vence en menos de 24 horas', async () => {
        const course = await createCourse('published');
        const team = await createTeam([await createCollaborator()]);
        await postAssignment({ courseId: course.id, teamId: team.id }).expect(201);
        await prisma.teamCourse.updateMany({
          where: { teamId: team.id },
          data: { dueAt: new Date(Date.now() + 3_600_000) },
        });
        await addNewcomer(team.id);

        const { body } = await listAssignable().expect(200);

        expect(body[course.id]).not.toContainEqual(expect.objectContaining({ teamId: team.id }));
      });

      it('no muestra equipos sin colaboradores activos', async () => {
        const course = await createCourse('published');
        const empty = await createTeam([]);

        const { body } = await listAssignable().expect(200);

        expect(body[course.id]).not.toContainEqual(expect.objectContaining({ teamId: empty.id }));
      });

      it('responde 403 a quien no es administrador', async () => {
        await listAssignable(tokens.collaboratorA).expect(403);
      });
    });

    it('responde 404 si el equipo es de otro workspace', async () => {
      const course = await createCourse('published');

      await postAssignment({ courseId: course.id, teamId: data.teamB }).expect(404);
    });

    it.each([
      ['courseId no es un UUID', { courseId: 'no-es-uuid', teamId: randomUUID() }],
      ['falta teamId', { courseId: randomUUID() }],
      [
        'dueAt no indica zona horaria',
        { courseId: randomUUID(), teamId: randomUUID(), dueAt: '2099-12-01T12:00:00' },
      ],
      [
        'dueAt ya pasó',
        { courseId: randomUUID(), teamId: randomUUID(), dueAt: '2020-01-01T00:00:00Z' },
      ],
      ['hay campos desconocidos', { courseId: randomUUID(), teamId: randomUUID(), extra: true }],
    ])('responde 400 si %s', async (_case, body) => {
      await postAssignment(body).expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      await postAssignment(
        { courseId: randomUUID(), teamId: randomUUID() },
        tokens.collaboratorA,
      ).expect(403);
    });

    it('responde 403 si el administrador no es miembro del workspace del header', async () => {
      await postAssignment({ courseId: randomUUID(), teamId: randomUUID() }, tokens.adminB).expect(
        403,
      );
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .post(assignmentsPath)
        .set('Authorization', tokens.adminA)
        .send({ courseId: randomUUID(), teamId: randomUUID() })
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .post(assignmentsPath)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ courseId: randomUUID(), teamId: randomUUID() })
        .expect(401);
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
          draftCourses: await prisma.course.count({ where: { workspaceId: data.workspaceA } }),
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

  describe('GET /api/dashboard/deadlines', () => {
    const deadlinesPath = '/api/dashboard/deadlines';
    const dueAt = '2099-06-15T12:00:00.000Z';
    const range = { from: '2099-06-01T00:00:00.000Z', to: '2099-07-01T00:00:00.000Z' };

    const listDeadlines = (query: object = range, token = tokens.adminA, workspaceId = data.workspaceA) =>
      request(app.getHttpServer())
        .get(deadlinesPath)
        .query(query)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId);

    const createCourse = (title: string, workspaceId = data.workspaceA) =>
      prisma.course.create({
        data: { title, workspaceId, versions: { create: { status: 'published' } } },
        select: { id: true, title: true, versions: { select: { id: true } } },
      });

    const createTeam = (name: string, workspaceId = data.workspaceA) =>
      prisma.team.create({ data: { name, workspaceId }, select: { id: true, name: true } });

    const createCollaborator = async () => {
      const { account, id } = await signup();
      await addMember(account.rut).expect(201);
      return id;
    };

    const giveCourse = (courseVersionId: string, teamId: string, date: string | null = dueAt) =>
      prisma.teamCourse.create({
        data: {
          workspaceId: data.workspaceA,
          teamId,
          courseVersionId,
          assignedBy: data.adminA,
          assignedAt: new Date('2000-01-01T00:00:00.000Z'),
          dueAt: date,
        },
      });

    const joinTeam = (teamId: string, userId: string) =>
      prisma.teamUser.create({ data: { teamId, userId, workspaceId: data.workspaceA } });

    const assign = (courseVersionId: string, userId: string) =>
      prisma.courseAssignment.create({
        data: {
          workspaceId: data.workspaceA,
          userId,
          courseVersionId,
          assignedBy: data.adminA,
        },
      });

    const addMemberWithCourse = async (teamId: string, courseVersionId: string) => {
      const userId = await createCollaborator();
      await joinTeam(teamId, userId);
      await assign(courseVersionId, userId);
      return userId;
    };

    const clearCourses = async () => {
      const inWorkspace = { workspaceId: data.workspaceA };
      const deadlineTeams = { ...inWorkspace, name: { startsWith: 'Plazos' } };
      await prisma.courseAssignment.deleteMany({ where: inWorkspace });
      await prisma.teamCourse.deleteMany({ where: inWorkspace });
      await prisma.courseVersion.deleteMany({ where: { course: inWorkspace } });
      await prisma.course.deleteMany({ where: inWorkspace });
      await prisma.teamUser.deleteMany({ where: { team: deadlineTeams } });
      await prisma.team.deleteMany({ where: deadlineTeams });
    };

    beforeEach(clearCourses);
    afterAll(clearCourses);

    it('entrega un evento por curso de equipo, contando a sus miembros con el curso', async () => {
      const course = await createCourse('Inducción');
      const team = await createTeam('Plazos Ventas');
      const version = course.versions[0].id;
      await giveCourse(version, team.id);
      await addMemberWithCourse(team.id, version);
      await addMemberWithCourse(team.id, version);
      await joinTeam(team.id, await createCollaborator());

      await listDeadlines().expect(200, {
        events: [
          {
            id: Buffer.from(`${course.id}:${team.id}:${dueAt}`).toString('base64url'),
            courseId: course.id,
            courseName: 'Inducción',
            teamId: team.id,
            teamName: 'Plazos Ventas',
            dueAt,
            assignmentCount: 2,
          },
        ],
      });
    });

    it('separa cursos, equipos y plazos distintos, ordenados por plazo', async () => {
      const first = await createCourse('A curso');
      const second = await createCourse('B curso');
      const teamA = await createTeam('Plazos A');
      const teamB = await createTeam('Plazos B');
      const later = '2099-06-20T12:00:00.000Z';
      await giveCourse(first.versions[0].id, teamA.id, later);
      await giveCourse(second.versions[0].id, teamA.id);
      await giveCourse(first.versions[0].id, teamB.id);

      const { body } = await listDeadlines().expect(200);

      expect(
        body.events.map(({ courseName, teamName, dueAt: date }: Record<string, string>) => [
          courseName,
          teamName,
          date,
        ]),
      ).toEqual([
        ['A curso', 'Plazos B', dueAt],
        ['B curso', 'Plazos A', dueAt],
        ['A curso', 'Plazos A', later],
      ]);
    });

    it('cuenta en cada equipo a quien tiene el curso por otro equipo', async () => {
      const course = await createCourse('Inducción');
      const teamA = await createTeam('Plazos A');
      const teamB = await createTeam('Plazos B');
      const version = course.versions[0].id;
      await giveCourse(version, teamA.id);
      await giveCourse(version, teamB.id);
      const member = await addMemberWithCourse(teamA.id, version);
      await joinTeam(teamB.id, member);

      const { body } = await listDeadlines().expect(200);

      const counts = body.events.map((event: { assignmentCount: number }) => event.assignmentCount);
      expect(counts).toEqual([1, 1]);
    });

    it('no cuenta a quien salió del equipo, pero mantiene el plazo del equipo', async () => {
      const course = await createCourse('Inducción');
      const team = await createTeam('Plazos Ventas');
      const version = course.versions[0].id;
      await giveCourse(version, team.id);
      const member = await addMemberWithCourse(team.id, version);
      await prisma.teamUser.updateMany({
        where: { teamId: team.id, userId: member },
        data: { leftAt: new Date() },
      });

      const { body } = await listDeadlines().expect(200);

      expect(body.events).toEqual([expect.objectContaining({ assignmentCount: 0 })]);
    });

    it('incluye el inicio del rango y excluye el fin', async () => {
      const course = await createCourse('Inducción');
      const teamA = await createTeam('Plazos A');
      const teamB = await createTeam('Plazos B');
      await giveCourse(course.versions[0].id, teamA.id, range.from);
      await giveCourse(course.versions[0].id, teamB.id, range.to);

      const { body } = await listDeadlines().expect(200);

      expect(body.events.map((event: { dueAt: string }) => event.dueAt)).toEqual([range.from]);
    });

    it('excluye los cursos de equipo sin plazo', async () => {
      const course = await createCourse('Inducción');
      const team = await createTeam('Plazos Ventas');
      await giveCourse(course.versions[0].id, team.id, null);

      await listDeadlines().expect(200, { events: [] });
    });

    it('cuenta a los miembros inactivos que tienen el curso', async () => {
      const course = await createCourse('Inducción');
      const team = await createTeam('Plazos Ventas');
      await giveCourse(course.versions[0].id, team.id);
      const inactive = await addMemberWithCourse(team.id, course.versions[0].id);
      await prisma.userWorkspace.update({
        where: { userId_workspaceId: { userId: inactive, workspaceId: data.workspaceA } },
        data: { status: 'inactive', deactivatedAt: new Date() },
      });

      const { body } = await listDeadlines().expect(200);

      expect(body.events[0].assignmentCount).toBe(1);
    });

    describe('cumplimiento con los plazos de los equipos', () => {
      const pastDue = '2020-06-15T12:00:00.000Z';
      const onTime = new Date('2020-06-10T12:00:00.000Z');

      const completeCourse = (userId: string, courseVersionId: string, completedAt: Date) =>
        prisma.courseAssignment.updateMany({
          where: { userId, courseVersionId },
          data: { status: 'completed', completedAt },
        });

      const getAsAdmin = (path: string) =>
        request(app.getHttpServer())
          .get(path)
          .set('Authorization', tokens.adminA)
          .set('X-Workspace-Id', data.workspaceA)
          .expect(200);

      it('evalúa a los miembros actuales de cada equipo contra su propio plazo', async () => {
        const course = await createCourse('Inducción');
        const team = await createTeam('Plazos Cumplimiento');
        const version = course.versions[0].id;
        await giveCourse(version, team.id, pastDue);
        const done = await addMemberWithCourse(team.id, version);
        await addMemberWithCourse(team.id, version);
        const left = await addMemberWithCourse(team.id, version);
        await completeCourse(done, version, onTime);
        await prisma.teamUser.updateMany({
          where: { teamId: team.id, userId: left },
          data: { leftAt: new Date() },
        });

        const { body } = await getAsAdmin('/api/dashboard/team-compliance');

        expect(body).toContainEqual({
          teamId: team.id,
          teamName: 'Plazos Cumplimiento',
          compliancePercentage: 50,
        });
      });

      it('en el resumen no evalúa a quien otro equipo le da más plazo', async () => {
        const course = await createCourse('Inducción');
        const expired = await createTeam('Plazos Vencido');
        const extended = await createTeam('Plazos Extendido');
        const version = course.versions[0].id;
        await giveCourse(version, expired.id, pastDue);
        await giveCourse(version, extended.id);
        const done = await addMemberWithCourse(expired.id, version);
        const withExtension = await addMemberWithCourse(expired.id, version);
        await joinTeam(extended.id, withExtension);
        await completeCourse(done, version, onTime);

        const { body } = await getAsAdmin('/api/dashboard/summary');

        expect(body).toMatchObject({ enrolledPeople: 2, compliancePercentage: 100 });
      });
    });

    it('no entrega plazos de otro workspace', async () => {
      const course = await createCourse('Inducción');
      const team = await createTeam('Plazos Ventas');
      await giveCourse(course.versions[0].id, team.id);

      await listDeadlines(range, tokens.adminB, data.workspaceB).expect(200, { events: [] });
    });

    it('entrega una lista vacía si no hay plazos en el rango', async () => {
      await listDeadlines().expect(200, { events: [] });
    });

    it.each([
      ['falta from', { to: range.to }],
      ['falta to', { from: range.from }],
      ['from no es una fecha', { ...range, from: 'ayer' }],
      ['to no indica zona horaria', { ...range, to: '2099-07-01T00:00:00' }],
      ['from es posterior a to', { from: range.to, to: range.from }],
      ['from es igual a to', { from: range.from, to: range.from }],
      ['hay un parámetro desconocido', { ...range, status: 'pending' }],
    ])('responde 400 si %s', async (_case, query) => {
      await listDeadlines(query).expect(400);
    });

    it('acepta un rango con offset', async () => {
      await listDeadlines({
        from: '2099-06-01T00:00:00+02:00',
        to: '2099-07-01T00:00:00-03:00',
      }).expect(200);
    });

    it('responde 403 a quien no es administrador', async () => {
      await listDeadlines(range, tokens.collaboratorA).expect(403);
    });

    it('responde 403 si el administrador no es miembro del workspace del header', async () => {
      await listDeadlines(range, tokens.adminB).expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get(deadlinesPath)
        .query(range)
        .set('Authorization', tokens.adminA)
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .get(deadlinesPath)
        .query(range)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(401);
    });
  });

  describe('GET /api/teams', () => {
    const teamsPath = '/api/teams';
    const listTeams = (query: object = {}) =>
      request(app.getHttpServer())
        .get(teamsPath)
        .query(query)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA);

    const createTeamWithMember = async () => {
      const { account, id: userId } = await signup();
      await addMember(account.rut).expect(201);
      const { body } = await request(app.getHttpServer())
        .post(teamsPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ name: `Equipo ${account.name}`, membersIds: [userId] })
        .expect(201);
      return { account, userId, teamId: body.id as string };
    };

    const deactivate = (userId: string) =>
      prisma.userWorkspace.update({
        where: { userId_workspaceId: { userId, workspaceId: data.workspaceA } },
        data: { status: 'inactive', deactivatedAt: new Date() },
      });

    const findTeam = (body: { teams: { id: string }[] }, teamId: string) =>
      body.teams.find(({ id }) => id === teamId);

    it('entrega los equipos del workspace con sus miembros', async () => {
      const { account, userId, teamId } = await createTeamWithMember();

      const { body } = await listTeams().expect(200);

      expect(findTeam(body, teamId)).toEqual({
        id: teamId,
        name: `Equipo ${account.name}`,
        members: [{ id: userId, name: account.name, status: 'active' }],
      });
    });

    it('no incluye equipos de otro workspace', async () => {
      const { body } = await listTeams().expect(200);

      expect(findTeam(body, data.teamA)).toBeDefined();
      expect(findTeam(body, data.teamB)).toBeUndefined();
    });

    it('incluye un equipo sin miembros', async () => {
      const { body } = await listTeams().expect(200);

      expect(findTeam(body, data.teamA)).toMatchObject({ members: [] });
    });

    it('sin status entrega miembros activos e inactivos', async () => {
      const { userId, teamId } = await createTeamWithMember();
      await deactivate(userId);

      const { body } = await listTeams().expect(200);

      expect(findTeam(body, teamId)).toMatchObject({
        members: [{ id: userId, status: 'inactive' }],
      });
    });

    it('con status=active excluye a los miembros inactivos y mantiene el equipo', async () => {
      const { userId, teamId } = await createTeamWithMember();
      await deactivate(userId);

      const { body } = await listTeams({ status: 'active' }).expect(200);

      expect(findTeam(body, teamId)).toMatchObject({ members: [] });
    });

    it('con status=inactive entrega solo a los miembros inactivos', async () => {
      const { userId, teamId } = await createTeamWithMember();
      const active = await createTeamWithMember();
      await deactivate(userId);

      const { body } = await listTeams({ status: 'inactive' }).expect(200);

      expect(findTeam(body, teamId)).toMatchObject({
        members: [{ id: userId, status: 'inactive' }],
      });
      expect(findTeam(body, active.teamId)).toMatchObject({ members: [] });
    });

    it('no incluye a quienes ya salieron del equipo', async () => {
      const { userId, teamId } = await createTeamWithMember();
      await prisma.teamUser.updateMany({ where: { teamId, userId }, data: { leftAt: new Date() } });

      const { body } = await listTeams().expect(200);

      expect(findTeam(body, teamId)).toMatchObject({ members: [] });
    });

    it('responde 200 con una lista vacía si el workspace no tiene equipos', async () => {
      const { id: workspaceId } = await prisma.workspace.create({
        data: {
          name: 'Sin equipos',
          organization: { connect: { id: (await prisma.workspace.findUniqueOrThrow({ where: { id: data.workspaceB } })).organizationId } },
          members: { create: { userId: data.adminB, role: 'admin' } },
        },
      });

      await request(app.getHttpServer())
        .get(teamsPath)
        .set('Authorization', tokens.adminB)
        .set('X-Workspace-Id', workspaceId)
        .expect(200, { teams: [] });

      await prisma.userWorkspace.deleteMany({ where: { workspaceId } });
      await prisma.workspace.delete({ where: { id: workspaceId } });
    });

    it.each([{ status: 'deleted' }, { status: 'ACTIVE' }, { status: '' }, { active: true }])(
      'responde 400 con la query %j',
      async (query) => {
        await listTeams(query).expect(400);
      },
    );

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .get(teamsPath)
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(403);
    });

    it('responde 403 si el usuario no es miembro del workspace', async () => {
      await request(app.getHttpServer())
        .get(teamsPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get(teamsPath)
        .set('Authorization', tokens.adminA)
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .get(teamsPath)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(401);
    });
  });

  describe('PATCH /api/teams/remove-members', () => {
    const removePath = '/api/teams/remove-members';
    const removeMembers = (body: object, token = tokens.adminA) =>
      request(app.getHttpServer())
        .patch(removePath)
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA)
        .send(body);

    const createTeamWithMember = async () => {
      const member = await signup();
      await addMember(member.account.rut).expect(201);
      const team = await prisma.team.create({
        data: { name: `Equipo ${member.account.name}`, workspaceId: data.workspaceA },
        select: { id: true },
      });
      await prisma.teamUser.create({
        data: { teamId: team.id, userId: member.id, workspaceId: data.workspaceA },
      });
      return { member, teamId: team.id };
    };

    const findActiveMembership = (teamId: string, userId: string) =>
      prisma.teamUser.findFirst({ where: { teamId, userId, leftAt: null } });

    it('retira al miembro del equipo y registra la salida', async () => {
      const { member, teamId } = await createTeamWithMember();

      await removeMembers({ teamId, membersIds: [member.id] }).expect(200);

      await expect(findActiveMembership(teamId, member.id)).resolves.toBeNull();
      await expect(
        prisma.teamUser.count({ where: { teamId, userId: member.id, leftAt: { not: null } } }),
      ).resolves.toBe(1);
      await expect(
        prisma.auditEvent.count({
          where: { entityId: member.id, description: { contains: 'retirado del equipo' } },
        }),
      ).resolves.toBe(1);
    });

    it('conserva la asignación del curso, pero quita el acceso', async () => {
      const { member, teamId } = await createTeamWithMember();
      const course = await prisma.course.create({
        data: {
          title: `Curso ${randomUserData().name}`,
          workspaceId: data.workspaceA,
          versions: { create: { status: 'published' } },
        },
        select: { id: true },
      });
      await request(app.getHttpServer())
        .post('/api/assignments')
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ courseId: course.id, teamId })
        .expect(201);
      const readCourse = () =>
        request(app.getHttpServer())
          .get(`${coursesPath}/${course.id}`)
          .set('Authorization', member.token)
          .set('X-Workspace-Id', data.workspaceA);
      await readCourse().expect(200);

      await removeMembers({ teamId, membersIds: [member.id] }).expect(200);

      await readCourse().expect(403);
      await expect(
        prisma.courseAssignment.count({
          where: { userId: member.id, courseVersion: { courseId: course.id } },
        }),
      ).resolves.toBe(1);
    });

    it('ignora a quien no es miembro activo del equipo', async () => {
      const { teamId } = await createTeamWithMember();
      const outsider = await signup();
      await addMember(outsider.account.rut).expect(201);

      await removeMembers({ teamId, membersIds: [outsider.id] }).expect(200);

      await expect(
        prisma.teamUser.count({ where: { teamId, userId: outsider.id } }),
      ).resolves.toBe(0);
    });

    it('responde 404 si el equipo es de otro workspace', async () => {
      const { member } = await createTeamWithMember();

      await removeMembers({ teamId: data.teamB, membersIds: [member.id] }).expect(404);
    });

    it('responde 400 si membersIds viene vacío', async () => {
      const { teamId } = await createTeamWithMember();

      await removeMembers({ teamId, membersIds: [] }).expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      const { member, teamId } = await createTeamWithMember();

      await removeMembers({ teamId, membersIds: [member.id] }, tokens.collaboratorA).expect(403);
      await expect(findActiveMembership(teamId, member.id)).resolves.not.toBeNull();
    });
  });

  describe('GET /api/workspaces/context', () => {
    it('entrega el usuario y el workspace del header', async () => {
      const response = await request(app.getHttpServer())
        .get(contextPath)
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
        .get(contextPath)
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(403);
    });
  });

  describe('GET /api/workspaces/members', () => {
    const listMembers = (query: object = {}) =>
      request(app.getHttpServer())
        .get(membersPath)
        .query(query)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA);

    it('filtra por rol y entrega los datos de cada miembro sin la contraseña', async () => {
      const { body } = await listMembers({ role: 'admin' }).expect(200);

      expect(body).toEqual({
        members: [
          {
            id: data.adminA,
            name: expect.any(String),
            email: expect.any(String),
            rut: expect.any(String),
            role: 'admin',
            status: 'active'
          },
        ],
        total: 1,
      });
    });

    it('no incluye miembros de otro workspace', async () => {
      const { body } = await listMembers({ take: 100 }).expect(200);
      const ids = body.members.map(({ id }: { id: string }) => id);

      expect(ids).toEqual(expect.arrayContaining([data.adminA, data.collaboratorA]));
      expect(ids).not.toContain(data.adminB);
    });

    describe('filtro por estado', () => {
      const memberIds = ({ body }: { body: { members: { id: string }[] } }) =>
        body.members.map(({ id }) => id);

      const addInactiveMember = async () => {
        const { account, id: userId } = await signup();
        await addMember(account.rut, 'instructor').expect(201);
        await prisma.userWorkspace.update({
          where: { userId_workspaceId: { userId, workspaceId: data.workspaceA } },
          data: { status: 'inactive', deactivatedAt: new Date() },
        });
        return userId;
      };

      it('con status=active excluye a los miembros inactivos', async () => {
        const inactiveId = await addInactiveMember();

        const response = await listMembers({ status: 'active', take: 100 }).expect(200);

        expect(memberIds(response)).toContain(data.adminA);
        expect(memberIds(response)).not.toContain(inactiveId);
      });

      it('con status=inactive entrega solo a los miembros inactivos', async () => {
        const inactiveId = await addInactiveMember();

        const response = await listMembers({ status: 'inactive', take: 100 }).expect(200);

        expect(memberIds(response)).toContain(inactiveId);
        expect(memberIds(response)).not.toContain(data.adminA);
        expect(response.body.total).toBe(response.body.members.length);
      });

      it('combina el estado con el rol', async () => {
        const inactiveId = await addInactiveMember();

        const instructors = await listMembers({
          status: 'inactive',
          role: 'instructor',
          take: 100,
        }).expect(200);
        const collaborators = await listMembers({
          status: 'inactive',
          role: 'collaborator',
          take: 100,
        }).expect(200);

        expect(memberIds(instructors)).toContain(inactiveId);
        expect(memberIds(collaborators)).not.toContain(inactiveId);
      });

      it('responde 200 con una lista vacía si ningún miembro tiene ese estado', async () => {
        await request(app.getHttpServer())
          .get(membersPath)
          .query({ status: 'inactive' })
          .set('Authorization', tokens.adminB)
          .set('X-Workspace-Id', data.workspaceB)
          .expect(200, { members: [], total: 0 });
      });

      it('no entrega miembros inactivos de otro workspace', async () => {
        const inactiveId = await addInactiveMember();

        const response = await request(app.getHttpServer())
          .get(membersPath)
          .query({ status: 'inactive', take: 100 })
          .set('Authorization', tokens.adminB)
          .set('X-Workspace-Id', data.workspaceB)
          .expect(200);

        expect(memberIds(response)).not.toContain(inactiveId);
      });

      it('sin status entrega miembros activos e inactivos', async () => {
        const inactiveId = await addInactiveMember();

        const response = await listMembers({ take: 100 }).expect(200);

        expect(memberIds(response)).toEqual(expect.arrayContaining([data.adminA, inactiveId]));
      });

      it.each(['deleted', 'ACTIVE', '', 'active,inactive'])(
        'responde 400 con status="%s"',
        async (status) => {
          const { body } = await listMembers({ status }).expect(400);

          expect(body.message).toEqual([expect.stringContaining('status')]);
        },
      );

      it('responde 400 si status se repite en la query', async () => {
        await listMembers({ status: ['active', 'inactive'] }).expect(400);
      });
    });

    it('pagina los resultados manteniendo el total', async () => {
      const first = await listMembers({ take: 1 }).expect(200);
      const second = await listMembers({ skip: 1, take: 1 }).expect(200);

      expect(first.body.members).toHaveLength(1);
      expect(second.body.members).toHaveLength(1);
      expect(second.body.members[0].id).not.toBe(first.body.members[0].id);
      expect(second.body.total).toBe(first.body.total);
      expect(first.body.total).toBeGreaterThanOrEqual(2);
    });

    it.each([{ role: 'superadmin' }, { take: 101 }, { skip: -1 }, { active: true }])(
      'responde 400 con la query %j',
      async (query) => {
        await listMembers(query).expect(400);
      },
    );

    it('responde 403 si el usuario es miembro pero no admin', async () => {
      await request(app.getHttpServer())
        .get(membersPath)
        .set('Authorization', tokens.collaboratorA)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(403);
    });

    it('responde 403 si el usuario no es miembro del workspace', async () => {
      await request(app.getHttpServer())
        .get(membersPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceB)
        .expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get(membersPath)
        .set('Authorization', tokens.adminA)
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .get(membersPath)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(401);
    });
  });

  describe('GET /api/workspaces/members/lookup', () => {
    const lookupPath = `${membersPath}/lookup`;
    const lookup = (query: object, token = tokens.adminA, workspaceId = data.workspaceA) =>
      request(app.getHttpServer())
        .get(lookupPath)
        .query(query)
        .set('Authorization', token)
        .set('X-Workspace-Id', workspaceId);

    it('entrega a un usuario que aún no es miembro del workspace', async () => {
      const { account, id } = await signup();

      await lookup({ rut: account.rut }).expect(200, {
        id,
        name: account.name,
        email: account.email,
        rut: account.rut,
      });
    });

    it('entrega a un usuario que ya es miembro del workspace', async () => {
      const { account, id } = await signup();
      await addMember(account.rut).expect(201);

      const { body } = await lookup({ rut: account.rut }).expect(200);

      expect(body.id).toBe(id);
    });

    it('no expone la contraseña', async () => {
      const { account } = await signup();

      const { body } = await lookup({ rut: account.rut }).expect(200);

      expect(body).not.toHaveProperty('passHash');
    });

    it('no crea una membresía', async () => {
      const { account, id } = await signup();

      await lookup({ rut: account.rut }).expect(200);

      await expect(
        prisma.userWorkspace.count({ where: { userId: id, workspaceId: data.workspaceA } }),
      ).resolves.toBe(0);
    });

    it('responde 404 si no hay una cuenta con ese rut', async () => {
      await lookup({ rut: randomUserData().rut }).expect(404);
    });

    it.each([
      ['falta', {}],
      ['tiene un dígito verificador incorrecto', { rut: '12345678-0' }],
      ['trae puntos', { rut: '12.345.678-5' }],
      ['no trae guion', { rut: '123456785' }],
      ['viene junto a un parámetro desconocido', { rut: '12345678-5', extra: 'true' }],
    ])('responde 400 si el rut %s', async (_case, query) => {
      await lookup(query).expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      await lookup({ rut: '12345678-5' }, tokens.collaboratorA).expect(403);
    });

    it('responde 403 si el administrador no es miembro del workspace del header', async () => {
      await lookup({ rut: '12345678-5' }, tokens.adminB).expect(403);
    });

    it('responde 400 sin X-Workspace-Id', async () => {
      await request(app.getHttpServer())
        .get(lookupPath)
        .query({ rut: '12345678-5' })
        .set('Authorization', tokens.adminA)
        .expect(400);
    });

    it('responde 401 sin token', async () => {
      await request(app.getHttpServer())
        .get(lookupPath)
        .query({ rut: '12345678-5' })
        .set('X-Workspace-Id', data.workspaceA)
        .expect(401);
    });
  });

  describe('DELETE /api/workspaces/members/:userId', () => {
    const deactivate = (userId: string, token = tokens.adminA) =>
      request(app.getHttpServer())
        .delete(`${membersPath}/${userId}`)
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA);
    const membership = (userId: string) =>
      prisma.userWorkspace.findUnique({
        where: { userId_workspaceId: { userId, workspaceId: data.workspaceA } },
      });

    it('desactiva la membresía sin borrarla y registra la auditoría', async () => {
      const { account, id } = await signup();
      await addMember(account.rut).expect(201);

      await deactivate(id).expect(204);

      await expect(membership(id)).resolves.toMatchObject({
        status: 'inactive',
        deactivatedAt: expect.any(Date),
      });
      await expect(
        prisma.auditEvent.count({ where: { entityId: id, workspaceId: data.workspaceA } }),
      ).resolves.toBe(2);
    });

    it('quita el acceso al workspace a la persona desactivada', async () => {
      const { account, id, token } = await signup();
      await addMember(account.rut).expect(201);

      await deactivate(id).expect(204);

      await request(app.getHttpServer())
        .get(contextPath)
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/me/workspaces')
        .set('Authorization', token)
        .expect(200, []);
    });

    it('quita al instructor desactivado de sus cursos y registra cada uno', async () => {
      const assignCourse = async (rut: string) => {
        const { body: course } = await request(app.getHttpServer())
          .post(coursesPath)
          .set('Authorization', tokens.adminA)
          .set('X-Workspace-Id', data.workspaceA)
          .send({ title: `Curso ${randomUserData().name}`, passingScore: 70 })
          .expect(201);
        await request(app.getHttpServer())
          .post(`${coursesPath}/${course.id}/instructor`)
          .set('Authorization', tokens.adminA)
          .set('X-Workspace-Id', data.workspaceA)
          .send({ instructorRut: rut })
          .expect(201);
        return course.id as string;
      };
      const instructor = await signup();
      const other = await signup();
      await addMember(instructor.account.rut, 'instructor').expect(201);
      await addMember(other.account.rut, 'instructor').expect(201);
      const courses = [
        await assignCourse(instructor.account.rut),
        await assignCourse(instructor.account.rut),
      ];
      const otherCourse = await assignCourse(other.account.rut);

      await deactivate(instructor.id).expect(204);

      await expect(
        prisma.course.findMany({ where: { id: { in: courses } }, select: { instructorId: true } }),
      ).resolves.toEqual([{ instructorId: null }, { instructorId: null }]);
      await expect(prisma.course.findUnique({ where: { id: otherCourse } })).resolves.toMatchObject({
        instructorId: other.id,
      });
      await expect(
        prisma.auditEvent.count({
          where: {
            entityId: { in: courses },
            description: { contains: 'al desactivarlo del workspace' },
          },
        }),
      ).resolves.toBe(2);
    });

    it('se puede reactivar agregando de nuevo a la persona', async () => {
      const { account, id } = await signup();
      await addMember(account.rut).expect(201);
      await deactivate(id).expect(204);

      await addMember(account.rut, 'instructor').expect(201);

      await expect(membership(id)).resolves.toMatchObject({
        status: 'active',
        role: 'instructor',
        deactivatedAt: null,
      });
    });

    it('responde 204 sin cambios si la membresía ya estaba inactiva', async () => {
      const { account, id } = await signup();
      await addMember(account.rut).expect(201);
      await deactivate(id).expect(204);
      const { deactivatedAt } = (await membership(id))!;

      await deactivate(id).expect(204);

      await expect(membership(id)).resolves.toMatchObject({ deactivatedAt });
    });

    it('responde 404 si la persona no es miembro del workspace', async () => {
      const { id } = await signup();

      await deactivate(id).expect(404);
    });

    it('responde 404 y no toca la membresía de otro workspace', async () => {
      await deactivate(data.adminB).expect(404);

      await expect(
        prisma.userWorkspace.findUnique({
          where: { userId_workspaceId: { userId: data.adminB, workspaceId: data.workspaceB } },
        }),
      ).resolves.toMatchObject({ status: 'active' });
    });

    it('responde 400 si el admin intenta desactivarse a sí mismo', async () => {
      await deactivate(data.adminA).expect(400);

      await expect(membership(data.adminA)).resolves.toMatchObject({ status: 'active' });
    });

    it('responde 400 si el id no es un UUID', async () => {
      await deactivate('no-es-uuid').expect(400);
    });

    it('responde 403 a quien no es administrador', async () => {
      await deactivate(data.adminA, tokens.collaboratorA).expect(403);
    });

    it('responde 403 si el administrador no es miembro del workspace del header', async () => {
      await deactivate(data.collaboratorA, tokens.adminB).expect(403);

      await expect(membership(data.collaboratorA)).resolves.toMatchObject({ status: 'active' });
    });
  });

  describe('POST /api/workspaces/members', () => {
    it('agrega el miembro y registra la auditoría en el workspace del admin', async () => {
      const { account, id: userId } = await signup();

      const response = await addMember(account.rut).expect(201);

      expect(response.body).toEqual({ id: userId, ...account });
      await expect(
        prisma.userWorkspace.findUnique({
          where: { userId_workspaceId: { userId, workspaceId: data.workspaceA } },
        }),
      ).resolves.toMatchObject({ role: 'collaborator', status: 'active' });
      await expect(
        prisma.auditEvent.count({ where: { entityId: userId, workspaceId: data.workspaceA } }),
      ).resolves.toBe(1);
    });

    it('da acceso al workspace a la persona registrada con su rol', async () => {
      const { account, token } = await signup();

      await request(app.getHttpServer())
        .get(contextPath)
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(403);

      await addMember(account.rut, 'instructor').expect(201);

      const { body } = await request(app.getHttpServer())
        .get('/api/me/workspaces')
        .set('Authorization', token)
        .expect(200);
      expect(body).toMatchObject([{ id: data.workspaceA, role: 'instructor' }]);
      await request(app.getHttpServer())
        .get(contextPath)
        .set('Authorization', token)
        .set('X-Workspace-Id', data.workspaceA)
        .expect(200);
    });

    it('acepta el rut con puntos', async () => {
      const { account, id } = await signup();
      const [body, verifier] = account.rut.split('-');
      const dotted = `${body.slice(0, -6)}.${body.slice(-6, -3)}.${body.slice(-3)}-${verifier}`;

      const response = await addMember(dotted).expect(201);

      expect(response.body.id).toBe(id);
    });

    it('responde 409 si el usuario ya es miembro activo', async () => {
      const { account } = await signup();

      await addMember(account.rut).expect(201);
      await addMember(account.rut).expect(409);
    });

    it('reactiva con el rol pedido a quien tenía la membresía inactiva', async () => {
      const { account, id: userId } = await signup();
      const where = { userId_workspaceId: { userId, workspaceId: data.workspaceA } };
      await addMember(account.rut).expect(201);
      await prisma.userWorkspace.update({
        where,
        data: { status: 'inactive', deactivatedAt: new Date() },
      });

      await addMember(account.rut, 'instructor').expect(201);

      await expect(prisma.userWorkspace.findUnique({ where })).resolves.toMatchObject({
        role: 'instructor',
        status: 'active',
        deactivatedAt: null,
      });
    });

    it('responde 404 sin crear una cuenta si no hay un usuario con ese rut', async () => {
      const { rut } = newMember();

      await request(app.getHttpServer())
        .post(membersPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ rut })
        .expect(404);

      await expect(prisma.user.count({ where: { rut } })).resolves.toBe(0);
    });

    it('responde 400 si se envían datos de creación de cuenta', async () => {
      await request(app.getHttpServer())
        .post(membersPath)
        .set('Authorization', tokens.adminA)
        .set('X-Workspace-Id', data.workspaceA)
        .send({ ...randomUserData(), password: 'secreto123' })
        .expect(400);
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
