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

interface CourseOptions {
  modules: number;
  questions?: number;
}

interface PublishedCourse {
  courseId: string;
  versionId: string;
  moduleIds: string[];
}

describe('Avance del colaborador (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let adminToken: string;

  const pastAssignedAt = new Date('2020-01-01T12:00:00.000Z');
  const pastDueAt = new Date('2020-01-15T12:00:00.000Z');
  const futureDueAt = '2099-06-15T12:00:00.000Z';

  const call = (method: 'get' | 'post' | 'patch', path: string, token = adminToken) =>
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
    return { id: body.id as string, token: `Bearer ${body.accessToken}` };
  };

  const createTeam = async (memberIds: string[]) => {
    const { body } = await call('post', '/teams')
      .send({ name: `Equipo ${randomUserData().name}`, membersIds: memberIds })
      .expect(201);
    return body.id as string;
  };

  const buildModules = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ title: `Módulo ${i + 1}`, position: i + 1 }));

  const buildQuestions = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ prompt: `Pregunta ${i + 1}`, position: i + 1 }));

  const createPublishedCourse = async ({
    modules,
    questions = 0,
  }: CourseOptions): Promise<PublishedCourse> => {
    const course = await prisma.course.create({
      data: {
        title: `Curso ${randomUserData().name}`,
        workspaceId: data.workspaceA,
        versions: {
          create: {
            status: 'published',
            publishedAt: new Date(),
            modules: { create: buildModules(modules) },
            questions: { create: buildQuestions(questions) },
          },
        },
      },
      select: {
        id: true,
        versions: {
          select: { id: true, modules: { select: { id: true }, orderBy: { position: 'asc' } } },
        },
      },
    });
    const [version] = course.versions;
    return {
      courseId: course.id,
      versionId: version.id,
      moduleIds: version.modules.map(({ id }) => id),
    };
  };

  const assignCourse = (courseId: string, teamId: string, dueAt?: string) =>
    call('post', '/assignments').send({ courseId, teamId, dueAt }).expect(201);

  const enrollInNewCourse = async (options: CourseOptions, dueAt?: string) => {
    const learner = await createCollaborator();
    const team = await createTeam([learner.id]);
    const course = await createPublishedCourse(options);
    await assignCourse(course.courseId, team, dueAt);
    return { learner, team, course };
  };

  const moduleRoute = (courseId: string, moduleId: string, action: 'open' | 'complete') =>
    `/me/courses/${courseId}/modules/${moduleId}/${action}`;

  const openModule = (courseId: string, moduleId: string, token: string) =>
    call('post', moduleRoute(courseId, moduleId, 'open'), token);

  const completeModule = (courseId: string, moduleId: string, token: string) =>
    call('post', moduleRoute(courseId, moduleId, 'complete'), token);

  const findAssignment = (userId: string, courseId: string) =>
    prisma.courseAssignment.findFirstOrThrow({
      where: { userId, courseVersion: { courseId } },
      select: { id: true, status: true, startedAt: true, completedAt: true },
    });

  const expireTeamCourse = (teamId: string, courseId: string) =>
    prisma.teamCourse.updateMany({
      where: { teamId, courseVersion: { courseId } },
      data: { assignedAt: pastAssignedAt, dueAt: pastDueAt },
    });

  const leaveTeam = (teamId: string, userId: string) =>
    call('patch', '/teams/remove-members').send({ teamId, membersIds: [userId] }).expect(200);

  const getMetrics = async (token: string) =>
    (await call('get', '/me/metrics', token).expect(200)).body;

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

  describe('abrir un módulo', () => {
    it('abrir dos veces deja una sola fila de progreso y la asignación en curso', async () => {
      const { learner, course } = await enrollInNewCourse({ modules: 2 });
      const [moduleId] = course.moduleIds;

      await openModule(course.courseId, moduleId, learner.token).expect(204);
      const first = await prisma.moduleProgress.findMany({ where: { moduleId } });
      await openModule(course.courseId, moduleId, learner.token).expect(204);
      const second = await prisma.moduleProgress.findMany({ where: { moduleId } });

      expect(second).toHaveLength(1);
      expect(second[0].startedAt).toEqual(first[0].startedAt);
      expect(second[0].completedAt).toBeNull();
      await expect(findAssignment(learner.id, course.courseId)).resolves.toMatchObject({
        status: 'in_progress',
        startedAt: expect.any(Date),
      });
    });
  });

  describe('completar un curso', () => {
    it('completar todos los módulos de un curso sin preguntas lo deja completado', async () => {
      const { learner, course } = await enrollInNewCourse({ modules: 2 });
      const [first, second] = course.moduleIds;

      const { body: half } = await completeModule(course.courseId, first, learner.token).expect(200);
      const { body: full } = await completeModule(course.courseId, second, learner.token).expect(200);

      expect(half).toEqual({ progressPercentage: 50, courseCompleted: false });
      expect(full).toEqual({ progressPercentage: 100, courseCompleted: true });
      await expect(findAssignment(learner.id, course.courseId)).resolves.toMatchObject({
        status: 'completed',
        completedAt: expect.any(Date),
      });
    });

    it('un curso con preguntas no se completa sin un intento aprobado', async () => {
      const { learner, course } = await enrollInNewCourse({ modules: 1, questions: 2 });
      const [moduleId] = course.moduleIds;

      const { body } = await completeModule(course.courseId, moduleId, learner.token).expect(200);

      expect(body).toEqual({ progressPercentage: 100, courseCompleted: false });
      await expect(findAssignment(learner.id, course.courseId)).resolves.toMatchObject({
        status: 'in_progress',
        completedAt: null,
      });
    });

    it('con un intento aprobado y todos los módulos, el curso queda completado', async () => {
      const { learner, course } = await enrollInNewCourse({ modules: 1, questions: 2 });
      const [moduleId] = course.moduleIds;
      const { id: assignmentId } = await findAssignment(learner.id, course.courseId);
      const submittedAt = new Date();
      await prisma.evaluationAttempt.create({
        data: { assignmentId, startedAt: submittedAt, submittedAt, score: 90, passed: true },
      });

      const { body } = await completeModule(course.courseId, moduleId, learner.token).expect(200);

      expect(body).toEqual({ progressPercentage: 100, courseCompleted: true });
    });

    it('completar de nuevo un módulo no cambia su fecha de término', async () => {
      const { learner, course } = await enrollInNewCourse({ modules: 2 });
      const [moduleId] = course.moduleIds;

      await completeModule(course.courseId, moduleId, learner.token).expect(200);
      const before = await prisma.moduleProgress.findFirstOrThrow({ where: { moduleId } });
      await completeModule(course.courseId, moduleId, learner.token).expect(200);
      const after = await prisma.moduleProgress.findFirstOrThrow({ where: { moduleId } });

      expect(after.completedAt).toEqual(before.completedAt);
    });

    describe('en paralelo', () => {
      const rounds = Array.from({ length: 5 }, (_, round) => round);
      const allCompleted = rounds.map(() => 'completed');

      const completeInParallel = (courseId: string, moduleIds: string[], token: string) =>
        Promise.all(moduleIds.map((id) => completeModule(courseId, id, token).expect(200)));

      const runFromInProgress = async () => {
        const { learner, course } = await enrollInNewCourse({ modules: 3 });
        const [first, ...rest] = course.moduleIds;
        await completeModule(course.courseId, first, learner.token).expect(200);
        await completeInParallel(course.courseId, rest, learner.token);
        return (await findAssignment(learner.id, course.courseId)).status;
      };

      const runFromPending = async () => {
        const { learner, course } = await enrollInNewCourse({ modules: 2 });
        await completeInParallel(course.courseId, course.moduleIds, learner.token);
        return (await findAssignment(learner.id, course.courseId)).status;
      };

      const collectStatuses = async (run: () => Promise<string>) => {
        const statuses: string[] = [];
        for (const _round of rounds) statuses.push(await run());
        return statuses;
      };

      it('completar los últimos módulos de un curso en curso lo deja completado', async () => {
        await expect(collectStatuses(runFromInProgress)).resolves.toEqual(allCompleted);
      }, 30_000);

      it('completar todos los módulos desde pending responde 200 y lo deja completado', async () => {
        await expect(collectStatuses(runFromPending)).resolves.toEqual(allCompleted);
      }, 30_000);
    });
  });

  describe('acceso', () => {
    it('un curso vencido permite abrir y responde 403 al completar', async () => {
      const { learner, team, course } = await enrollInNewCourse({ modules: 1 }, futureDueAt);
      const [moduleId] = course.moduleIds;
      await expireTeamCourse(team, course.courseId);

      await openModule(course.courseId, moduleId, learner.token).expect(204);
      const { body } = await completeModule(course.courseId, moduleId, learner.token).expect(403);

      expect(body.message).toBe('El plazo del curso venció; solo puedes revisar el material');
    });

    it('un curso revocado responde 403 en ambas rutas', async () => {
      const { learner, team, course } = await enrollInNewCourse({ modules: 1 });
      const [moduleId] = course.moduleIds;
      await leaveTeam(team, learner.id);

      const { body } = await openModule(course.courseId, moduleId, learner.token).expect(403);
      await completeModule(course.courseId, moduleId, learner.token).expect(403);

      expect(body.message).toBe('Ya no tienes acceso a este curso');
    });

    it('responde 403 a quien no tiene el curso asignado', async () => {
      const learner = await createCollaborator();
      const course = await createPublishedCourse({ modules: 1 });
      const [moduleId] = course.moduleIds;

      const { body } = await openModule(course.courseId, moduleId, learner.token).expect(403);

      expect(body.message).toBe('No tienes acceso a este curso');
    });

    it('un módulo de otra versión del curso responde 404', async () => {
      const { learner, course } = await enrollInNewCourse({ modules: 1 });
      const draft = await prisma.courseVersion.create({
        data: { courseId: course.courseId, modules: { create: buildModules(1) } },
        select: { modules: { select: { id: true } } },
      });
      const [otherModule] = draft.modules;

      await openModule(course.courseId, otherModule.id, learner.token).expect(404);
      await completeModule(course.courseId, otherModule.id, learner.token).expect(404);
    });
  });

  describe('GET /me/metrics', () => {
    it('un usuario sin asignaciones recibe ceros y ningún curso', async () => {
      const learner = await createCollaborator();

      await expect(getMetrics(learner.token)).resolves.toEqual({
        summary: { assigned: 0, completed: 0, overdueIncomplete: 0, active: 0 },
        courses: [],
      });
    });

    it('cuenta cada curso en un estado y assigned es la suma, sin revocados', async () => {
      const learner = await createCollaborator();
      const team = await createTeam([learner.id]);
      const leftTeam = await createTeam([learner.id]);
      const completed = await createPublishedCourse({ modules: 1 });
      const overdue = await createPublishedCourse({ modules: 2 });
      const active = await createPublishedCourse({ modules: 2 });
      const revoked = await createPublishedCourse({ modules: 1 });
      await assignCourse(completed.courseId, team);
      await assignCourse(overdue.courseId, team, futureDueAt);
      await assignCourse(active.courseId, team, futureDueAt);
      await assignCourse(revoked.courseId, leftTeam);
      await completeModule(completed.courseId, completed.moduleIds[0], learner.token).expect(200);
      await completeModule(active.courseId, active.moduleIds[0], learner.token).expect(200);
      await expireTeamCourse(team, overdue.courseId);
      await leaveTeam(leftTeam, learner.id);

      const { summary, courses } = await getMetrics(learner.token);

      expect(summary).toEqual({ assigned: 3, completed: 1, overdueIncomplete: 1, active: 1 });
      expect(summary.assigned).toBe(summary.completed + summary.overdueIncomplete + summary.active);
      expect(courses).toHaveLength(3);
      expect(courses).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            courseId: completed.courseId,
            state: 'completed',
            progressPercentage: 100,
          }),
          expect.objectContaining({
            courseId: overdue.courseId,
            state: 'overdue_incomplete',
            dueAt: pastDueAt.toISOString(),
          }),
          expect.objectContaining({
            courseId: active.courseId,
            state: 'active',
            completedModules: 1,
            totalModules: 2,
            progressPercentage: 50,
          }),
        ]),
      );
    });
  });
});
