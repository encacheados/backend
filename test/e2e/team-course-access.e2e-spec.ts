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

describe('Acceso a cursos por equipos (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let adminToken: string;

  const earlierDueAt = '2099-06-15T12:00:00.000Z';
  const laterDueAt = '2099-09-15T12:00:00.000Z';
  const emptyGroups = { completed: [], inProgress: [], blocked: [] };

  const call = (
    method: 'get' | 'post' | 'patch',
    path: string,
    token = adminToken,
    workspaceId = data.workspaceA,
  ) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', token)
      .set('X-Workspace-Id', workspaceId);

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

  const createPublishedCourse = async (workspaceId = data.workspaceA) => {
    const course = await prisma.course.create({
      data: {
        title: `Curso ${randomUserData().name}`,
        workspaceId,
        versions: { create: { status: 'published', publishedAt: new Date() } },
      },
      select: { id: true },
    });
    return course.id;
  };

  const assignCourse = (courseId: string, teamId: string, dueAt?: string) =>
    call('post', '/assignments').send({ courseId, teamId, dueAt });

  const joinTeam = (teamId: string, userId: string) =>
    call('patch', '/teams/assign-members').send({ teamId, membersIds: [userId] }).expect(200);

  const leaveTeam = (teamId: string, userId: string) =>
    call('patch', '/teams/remove-members').send({ teamId, membersIds: [userId] }).expect(200);

  const readCourseRoutes = async (courseId: string, token: string) => {
    const paths = ['', '/modules', '/questions', '/evaluation'].map(
      (suffix) => `/courses/${courseId}${suffix}`,
    );
    const responses = await Promise.all(paths.map((path) => call('get', path, token)));
    return responses.map(({ status }) => status);
  };

  const listMyCourses = async (token: string) =>
    (await call('get', '/me/courses', token).expect(200)).body;

  const listMyAssignments = async (token: string) =>
    (await call('get', '/me/assignments', token).expect(200)).body;

  const countAssignments = (userId: string, courseId: string) =>
    prisma.courseAssignment.count({ where: { userId, courseVersion: { courseId } } });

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

  it('mantiene el acceso por otro equipo y lo pierde al salir de todos', async () => {
    const ana = await createCollaborator();
    const teamA = await createTeam([ana.id]);
    const teamB = await createTeam([ana.id]);
    const courseId = await createPublishedCourse();
    await assignCourse(courseId, teamA).expect(201);
    await assignCourse(courseId, teamB).expect(201);

    await leaveTeam(teamA, ana.id);

    await expect(readCourseRoutes(courseId, ana.token)).resolves.toEqual([200, 200, 200, 200]);
    expect((await listMyCourses(ana.token)).inProgress).toEqual([
      expect.objectContaining({ id: courseId, teams: [expect.objectContaining({ id: teamB })] }),
    ]);

    await leaveTeam(teamB, ana.id);

    await expect(readCourseRoutes(courseId, ana.token)).resolves.toEqual([403, 403, 403, 403]);
    await expect(listMyCourses(ana.token)).resolves.toEqual(emptyGroups);
    await expect(listMyAssignments(ana.token)).resolves.toEqual([
      expect.objectContaining({ courseId, accessState: 'revoked', canViewMaterials: false }),
    ]);
    await expect(countAssignments(ana.id, courseId)).resolves.toBe(1);
  });

  it('al volver al equipo recupera el mismo seguimiento y su avance', async () => {
    const ana = await createCollaborator();
    const team = await createTeam([ana.id]);
    const courseId = await createPublishedCourse();
    await assignCourse(courseId, team).expect(201);
    const [before] = await listMyAssignments(ana.token);
    await prisma.courseAssignment.updateMany({
      where: { userId: ana.id },
      data: { status: 'in_progress', startedAt: new Date() },
    });

    await leaveTeam(team, ana.id);
    await joinTeam(team, ana.id);

    const [after] = await listMyAssignments(ana.token);
    expect(after).toMatchObject({ assignmentId: before.assignmentId, status: 'in_progress' });
    await expect(readCourseRoutes(courseId, ana.token)).resolves.toEqual([200, 200, 200, 200]);
  });

  it('no duplica el seguimiento al recibir el curso por un segundo equipo', async () => {
    const ana = await createCollaborator();
    const teamA = await createTeam([ana.id]);
    const teamB = await createTeam([ana.id]);
    const courseId = await createPublishedCourse();

    await assignCourse(courseId, teamA).expect(201);
    const { body } = await assignCourse(courseId, teamB).expect(201);

    expect(body).toMatchObject({ createdAssignmentsCount: 0, skippedAssignmentsCount: 1 });
    await expect(countAssignments(ana.id, courseId)).resolves.toBe(1);
  });

  it('repetir la asignación o enviarla en paralelo no crea duplicados', async () => {
    const bea = await createCollaborator();
    const team = await createTeam([bea.id]);
    const courseId = await createPublishedCourse();

    const responses = await Promise.all([
      assignCourse(courseId, team),
      assignCourse(courseId, team),
    ]);
    await assignCourse(courseId, team).expect(409);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    await expect(countAssignments(bea.id, courseId)).resolves.toBe(1);
    await expect(
      prisma.teamCourse.count({ where: { teamId: team, courseVersion: { courseId } } }),
    ).resolves.toBe(1);
  });

  it('un miembro nuevo aparece en asignables y recibe el plazo del equipo', async () => {
    const ana = await createCollaborator();
    const carla = await createCollaborator();
    const team = await createTeam([ana.id]);
    const courseId = await createPublishedCourse();
    await assignCourse(courseId, team, earlierDueAt).expect(201);
    await joinTeam(team, carla.id);

    const { body: assignable } = await call('get', '/assignments/assignable-teams').expect(200);
    expect(assignable[courseId]).toContainEqual(
      expect.objectContaining({
        teamId: team,
        pendingMembersCount: 1,
        hasCourse: true,
        dueAt: earlierDueAt,
      }),
    );

    const { body } = await assignCourse(courseId, team, laterDueAt).expect(201);

    expect(body).toMatchObject({ dueAt: earlierDueAt, createdAssignmentsCount: 1 });
    await expect(listMyAssignments(carla.token)).resolves.toEqual([
      expect.objectContaining({ courseId, dueAt: earlierDueAt }),
    ]);
  });

  it('usa el plazo más lejano entre sus equipos y vuelve al otro al salir', async () => {
    const ana = await createCollaborator();
    const teamA = await createTeam([ana.id]);
    const teamB = await createTeam([ana.id]);
    const courseId = await createPublishedCourse();
    await assignCourse(courseId, teamA, earlierDueAt).expect(201);
    await assignCourse(courseId, teamB, laterDueAt).expect(201);

    expect((await listMyCourses(ana.token)).inProgress).toEqual([
      expect.objectContaining({ id: courseId, dueAt: laterDueAt }),
    ]);
    await expect(listMyAssignments(ana.token)).resolves.toEqual([
      expect.objectContaining({ dueAt: laterDueAt }),
    ]);

    await leaveTeam(teamB, ana.id);

    expect((await listMyCourses(ana.token)).inProgress).toEqual([
      expect.objectContaining({ id: courseId, dueAt: earlierDueAt }),
    ]);
  });

  it('no permite usar cursos, equipos ni workspaces ajenos', async () => {
    const ana = await createCollaborator();
    const team = await createTeam([ana.id]);
    const ownCourse = await createPublishedCourse();
    const foreignCourse = await createPublishedCourse(data.workspaceB);

    await assignCourse(foreignCourse, team).expect(404);
    await assignCourse(ownCourse, data.teamB).expect(404);
    await call('get', `/courses/${foreignCourse}`, ana.token).expect(404);
    await call('get', '/me/courses', ana.token, data.workspaceB).expect(403);
    await call('patch', '/teams/remove-members')
      .send({ teamId: data.teamB, membersIds: [ana.id] })
      .expect(404);
  });

  describe('estado de acceso de la asignación', () => {
    const pastAssignedAt = new Date('2020-01-01T12:00:00.000Z');
    const pastDueAt = new Date('2020-01-15T12:00:00.000Z');

    const expireTeamCourse = (teamId: string, courseId: string) =>
      prisma.teamCourse.updateMany({
        where: { teamId, courseVersion: { courseId } },
        data: { assignedAt: pastAssignedAt, dueAt: pastDueAt },
      });

    const completeAssignment = (userId: string, courseId: string, completedAt: Date) =>
      prisma.courseAssignment.updateMany({
        where: { userId, courseVersion: { courseId } },
        data: { status: 'completed', startedAt: pastDueAt, completedAt },
      });

    const completeFirstOfTwoModules = async (userId: string, courseId: string) => {
      const assignment = await prisma.courseAssignment.findFirstOrThrow({
        where: { userId, courseVersion: { courseId } },
        select: { id: true, courseVersionId: true },
      });
      const [first] = await prisma.module.createManyAndReturn({
        data: [1, 2].map((position) => ({
          courseVersionId: assignment.courseVersionId,
          title: `Módulo ${position}`,
          position,
        })),
        select: { id: true },
      });
      const completedAt = new Date();
      await prisma.moduleProgress.create({
        data: { assignmentId: assignment.id, moduleId: first.id, startedAt: completedAt, completedAt },
      });
    };

    it('una asignación vencida se puede leer y queda en solo lectura', async () => {
      const ana = await createCollaborator();
      const team = await createTeam([ana.id]);
      const courseId = await createPublishedCourse();
      await assignCourse(courseId, team, laterDueAt).expect(201);
      await expireTeamCourse(team, courseId);

      await expect(readCourseRoutes(courseId, ana.token)).resolves.toEqual([200, 200, 200, 200]);
      await expect(listMyAssignments(ana.token)).resolves.toEqual([
        expect.objectContaining({
          courseId,
          dueAt: pastDueAt.toISOString(),
          accessState: 'overdue_read_only',
          canViewMaterials: true,
          canTakeEvaluation: false,
        }),
      ]);
    });

    it('una asignación revocada responde 403 por URL directa y conserva su avance', async () => {
      const ana = await createCollaborator();
      const team = await createTeam([ana.id]);
      const courseId = await createPublishedCourse();
      await assignCourse(courseId, team).expect(201);
      await completeFirstOfTwoModules(ana.id, courseId);

      await leaveTeam(team, ana.id);

      await expect(readCourseRoutes(courseId, ana.token)).resolves.toEqual([403, 403, 403, 403]);
      const { body } = await call('get', `/courses/${courseId}/modules`, ana.token).expect(403);
      expect(body.message).toBe('Ya no tienes acceso a este curso');
      await expect(listMyAssignments(ana.token)).resolves.toEqual([
        expect.objectContaining({
          courseId,
          dueAt: null,
          progressPercentage: 50,
          accessState: 'revoked',
          canViewMaterials: false,
          canTakeEvaluation: false,
        }),
      ]);
    });

    it('responde 403 sin acceso a quien nunca tuvo el curso', async () => {
      const ana = await createCollaborator();
      const courseId = await createPublishedCourse();

      const { body } = await call('get', `/courses/${courseId}`, ana.token).expect(403);

      expect(body.message).toBe('No tienes acceso a este curso');
    });

    it('un curso que llega por dos equipos es una sola fila y salir de uno no lo revoca', async () => {
      const ana = await createCollaborator();
      const teamA = await createTeam([ana.id]);
      const teamB = await createTeam([ana.id]);
      const courseId = await createPublishedCourse();
      await assignCourse(courseId, teamA).expect(201);
      await assignCourse(courseId, teamB).expect(201);

      await leaveTeam(teamA, ana.id);

      await expect(listMyAssignments(ana.token)).resolves.toEqual([
        expect.objectContaining({ courseId, accessState: 'active', canViewMaterials: true }),
      ]);
      await expect(readCourseRoutes(courseId, ana.token)).resolves.toEqual([200, 200, 200, 200]);
    });

    it('un curso completado tarde sigue activo y no queda a tiempo', async () => {
      const ana = await createCollaborator();
      const team = await createTeam([ana.id]);
      const courseId = await createPublishedCourse();
      await assignCourse(courseId, team, laterDueAt).expect(201);
      await expireTeamCourse(team, courseId);
      const completedAt = new Date();
      await completeAssignment(ana.id, courseId, completedAt);

      await expect(listMyAssignments(ana.token)).resolves.toEqual([
        expect.objectContaining({
          courseId,
          status: 'completed',
          completedAt: completedAt.toISOString(),
          completedOnTime: false,
          accessState: 'active',
          canViewMaterials: true,
          canTakeEvaluation: false,
        }),
      ]);
    });
  });
});
