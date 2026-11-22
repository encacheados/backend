import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { QuestionResponse } from '../../src/courses/questions/course-question.response';
import { VersionStatus } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { LocalStorageService } from '../../src/storage/local-storage.service';
import { StorageService } from '../../src/storage/storage.service';
import { TenantFixtures, createTenantFixtures, deleteTenantFixtures } from '../support/tenant-fixtures';

type Actor = 'adminA' | 'instructorA' | 'instructorA2' | 'collaboratorA';
type Method = 'get' | 'post' | 'patch' | 'delete';

// Requiere Postgres con las migraciones aplicadas (npm run db:up && npm run db:deploy).
describe('Edición de cursos (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let storageDir: string;
  const tokens = {} as Record<Actor, string>;
  const pdf = Buffer.from('%PDF-1.4 contenido de prueba');

  const call = (method: Method, path: string, actor: Actor) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', tokens[actor])
      .set('X-Workspace-Id', data.workspaceA);

  const createAssignedCourse = async (title: string): Promise<string> => {
    const { body } = await call('post', '/courses', 'adminA')
      .send({ title: `${title} ${randomUUID().slice(0, 8)}`, description: 'Inicial', passingScore: 70 })
      .expect(201);
    await call('post', `/courses/${body.id}/instructor`, 'adminA')
      .send({ instructorRut: data.instructorARut })
      .expect(201);
    return body.id;
  };

  const createModule = async (courseId: string, name: string): Promise<string> => {
    const { body } = await call('post', `/courses/${courseId}/modules`, 'instructorA')
      .send({ name })
      .expect(201);
    return body.id;
  };

  const question = {
    prompt: 'Which SQL clause filters grouped rows?',
    options: [
      { content: 'WHERE', isCorrect: false },
      { content: 'HAVING', isCorrect: true },
      { content: 'ORDER BY', isCorrect: false },
    ],
  };

  const uploadPdf = async (courseId: string, moduleId: string) => {
    const filePath = `/courses/${courseId}/modules/${moduleId}/file`;
    const { body } = await call('post', filePath, 'instructorA')
      .send({ fileName: 'intro.pdf', mimeType: 'application/pdf', sizeBytes: pdf.length })
      .expect(201);
    await request(app.getHttpServer())
      .put(new URL(body.upload.url).pathname)
      .set(body.upload.headers)
      .send(pdf)
      .expect(204);
    await call('post', `${filePath}/confirm`, 'instructorA').expect(200);
  };

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'trace-courses-e2e-'));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(new LocalStorageService(storageDir))
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    data = await createTenantFixtures(prisma);
    const jwt = app.get(JwtService);
    for (const actor of ['adminA', 'instructorA', 'instructorA2', 'collaboratorA'] as const) {
      tokens[actor] = `Bearer ${await jwt.signAsync({ sub: data[actor] })}`;
    }
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await app?.close();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  describe('flujo principal: del admin a publicar', () => {
    let courseId: string;
    let moduleId: string;

    beforeAll(async () => {
      courseId = await createAssignedCourse('Bases de datos');
    });

    it('el instructor ve el curso con name y lo que falta para publicar', async () => {
      const { body } = await call('get', `/courses/${courseId}`, 'instructorA').expect(200);

      expect(body).toMatchObject({
        id: courseId,
        name: expect.stringMatching(/^Bases de datos/),
        description: 'Inicial',
        status: 'draft',
        instructor: { id: data.instructorA },
        readiness: {
          ready: false,
          missing: ['Agrega al menos un módulo', 'Agrega al menos una pregunta'],
        },
      });
    });

    it('el instructor edita los datos y la evaluación', async () => {
      const name = `Intro to Databases ${randomUUID().slice(0, 8)}`;
      const { body } = await call('patch', `/courses/${courseId}`, 'instructorA')
        .send({ name, description: 'Relational modeling.', passingScore: 40, maxAttempts: 2 })
        .expect(200);

      expect(body).toMatchObject({ id: courseId, name, description: 'Relational modeling.' });
    });

    it('GET /evaluation devuelve los valores nuevos', async () => {
      const { body } = await call('get', `/courses/${courseId}/evaluation`, 'instructorA').expect(200);

      expect(body).toEqual({ courseId, maxAttempts: 2, passingScore: 40 });
    });

    it('crea un módulo sin archivo', async () => {
      const { body } = await call('post', `/courses/${courseId}/modules`, 'instructorA')
        .send({ name: 'Módulo 1: Modelo relacional' })
        .expect(201);

      expect(body).toEqual({
        id: expect.any(String),
        courseId,
        name: 'Módulo 1: Modelo relacional',
        position: 1,
        file: null,
      });
      moduleId = body.id;
    });

    it('sube el archivo del módulo y GET /modules lo muestra', async () => {
      await uploadPdf(courseId, moduleId);

      const { body } = await call('get', `/courses/${courseId}/modules`, 'instructorA').expect(200);

      expect(body).toEqual([
        {
          id: moduleId,
          courseId,
          name: 'Módulo 1: Modelo relacional',
          position: 1,
          file: {
            name: 'intro.pdf',
            mimeType: 'application/pdf',
            size: pdf.length,
            url: expect.stringContaining('/api/local-storage/'),
            previewUrl: expect.stringContaining('/api/local-storage/'),
          },
        },
      ]);
    });

    it('agrega una pregunta con sus opciones en orden', async () => {
      const { body } = await call('post', `/courses/${courseId}/questions`, 'instructorA')
        .send(question)
        .expect(201);

      expect(body).toMatchObject({ courseId, prompt: question.prompt, position: 1 });
      expect(body.options).toEqual(
        question.options.map((option) => ({ id: expect.any(String), ...option })),
      );
    });

    it('publica el curso', async () => {
      const { body } = await call('post', `/courses/${courseId}/publish`, 'instructorA').expect(200);

      expect(body).toEqual({ id: courseId, status: 'published', publishedAt: expect.any(String) });
    });

    it('el admin ve el curso publicado en su listado', async () => {
      const { body } = await call('get', '/courses?status=published', 'adminA').expect(200);

      expect(body.courses.map(({ id }: { id: string }) => id)).toContain(courseId);
    });

    it('un curso publicado ya no se puede editar', async () => {
      await call('patch', `/courses/${courseId}`, 'instructorA').send({ passingScore: 50 }).expect(409);
      await call('post', `/courses/${courseId}/modules`, 'instructorA').send({ name: 'Otro' }).expect(409);
    });

    describe('colaborador', () => {
      it('sin asignación no puede leer las preguntas', async () => {
        await call('get', `/courses/${courseId}/questions`, 'collaboratorA').expect(403);
      });

      it('con asignación lee las preguntas sin isCorrect y la evaluación', async () => {
        const published = await prisma.courseVersion.findFirstOrThrow({
          where: { courseId, status: VersionStatus.published },
        });
        const link = {
          workspaceId: data.workspaceA,
          assignedBy: data.adminA,
          courseVersionId: published.id,
        };
        await prisma.courseAssignment.create({ data: { ...link, userId: data.collaboratorA } });
        await call('get', `/courses/${courseId}/questions`, 'collaboratorA').expect(403);

        await prisma.teamCourse.create({ data: { ...link, teamId: data.teamA } });
        await prisma.teamUser.create({
          data: { teamId: data.teamA, userId: data.collaboratorA, workspaceId: data.workspaceA },
        });

        const { body } = await call('get', `/courses/${courseId}/questions`, 'collaboratorA').expect(200);
        expect(body[0].options).toEqual(
          question.options.map(({ content }) => ({ id: expect.any(String), content })),
        );

        await call('get', `/courses/${courseId}/evaluation`, 'collaboratorA').expect(200);
        const course = await call('get', `/courses/${courseId}`, 'collaboratorA').expect(200);
        expect(course.body).not.toHaveProperty('readiness');
      });

      it('rinde la evaluación después de completar los módulos', async () => {
        const path = `/courses/${courseId}/evaluation/attempts`;
        const { body: questions } = await call('get', `/courses/${courseId}/questions`, 'collaboratorA');
        const answerWith = (content: string) => ({
          answers: [
            {
              questionId: questions[0].id,
              optionId: questions[0].options.find((option: { content: string }) => option.content === content).id,
            },
          ],
        });
        const assignment = await prisma.courseAssignment.findFirstOrThrow({
          where: { userId: data.collaboratorA, courseVersion: { courseId } },
        });

        await call('post', path, 'instructorA').send(answerWith('HAVING')).expect(403);
        const blocked = await call('post', path, 'collaboratorA').send(answerWith('HAVING')).expect(409);
        expect(blocked.body.message).toBe('Debes completar todos los módulos antes de rendir la evaluación');

        const completed = await call('post', `/me/courses/${courseId}/modules/${moduleId}/complete`, 'collaboratorA')
          .expect(200);
        expect(completed.body).toEqual({ progressPercentage: 100, courseCompleted: false });

        const failed = await call('post', path, 'collaboratorA').send(answerWith('WHERE')).expect(201);
        expect(failed.body).toEqual({
          attemptNumber: 1,
          score: 0,
          passed: false,
          passingScore: 40,
          attemptsLeft: 1,
        });
        await expect(
          prisma.courseAssignment.findUniqueOrThrow({ where: { id: assignment.id } }),
        ).resolves.toMatchObject({ status: 'in_progress', completedAt: null });

        const passed = await call('post', path, 'collaboratorA').send(answerWith('HAVING')).expect(201);
        expect(passed.body).toMatchObject({ attemptNumber: 2, score: 100, passed: true, attemptsLeft: 0 });
        await expect(
          prisma.courseAssignment.findUniqueOrThrow({ where: { id: assignment.id } }),
        ).resolves.toMatchObject({ status: 'completed', completedAt: expect.any(Date) });
        await expect(
          prisma.certificate.count({ where: { assignmentId: assignment.id } }),
        ).resolves.toBe(1);

        await call('post', path, 'collaboratorA').send(answerWith('HAVING')).expect(409);
      });

      it('al salir del equipo pierde el acceso aunque conserve su asignación', async () => {
        await prisma.teamUser.updateMany({
          where: { teamId: data.teamA, userId: data.collaboratorA, leftAt: null },
          data: { leftAt: new Date() },
        });

        await call('get', `/courses/${courseId}`, 'collaboratorA').expect(403);
        await call('get', `/courses/${courseId}/modules`, 'collaboratorA').expect(403);
        await call('get', `/courses/${courseId}/questions`, 'collaboratorA').expect(403);
        await call('get', `/courses/${courseId}/evaluation`, 'collaboratorA').expect(403);
        await expect(
          prisma.courseAssignment.count({ where: { userId: data.collaboratorA } }),
        ).resolves.toBe(1);
      });
    });
  });

  describe('permisos y errores', () => {
    let courseId: string;
    let moduleId: string;

    beforeAll(async () => {
      courseId = await createAssignedCourse('Seguridad');
      moduleId = await createModule(courseId, 'Normativa');
    });

    it('el admin no puede editar el curso', async () => {
      await call('patch', `/courses/${courseId}`, 'adminA').send({ name: 'X' }).expect(403);
      await call('post', `/courses/${courseId}/modules`, 'adminA').send({ name: 'X' }).expect(403);
    });

    it('un instructor no asignado no puede editar ni leer el curso', async () => {
      await call('patch', `/courses/${courseId}`, 'instructorA2').send({ name: 'X' }).expect(403);
      await call('get', `/courses/${courseId}`, 'instructorA2').expect(403);
    });

    it('un curso inexistente responde 404', async () => {
      await call('get', `/courses/${randomUUID()}`, 'instructorA').expect(404);
      await call('patch', `/courses/${randomUUID()}`, 'instructorA').send({ name: 'X' }).expect(404);
    });

    it('una pregunta con dos opciones correctas responde 400', async () => {
      const { body } = await call('post', `/courses/${courseId}/questions`, 'instructorA')
        .send({
          prompt: '¿Cuál?',
          options: [
            { content: 'A', isCorrect: true },
            { content: 'B', isCorrect: true },
          ],
        })
        .expect(400);

      expect(body.message).toContain('options debe tener exactamente una opción correcta');
    });

    it('un archivo .exe responde 422', async () => {
      await call('post', `/courses/${courseId}/modules/${moduleId}/file`, 'instructorA')
        .send({ fileName: 'virus.exe', mimeType: 'application/x-msdownload', sizeBytes: 100 })
        .expect(422);
    });

    it('publicar un curso con un módulo sin archivo responde 422 con lo que falta', async () => {
      await call('post', `/courses/${courseId}/questions`, 'instructorA').send(question).expect(201);

      const { body } = await call('post', `/courses/${courseId}/publish`, 'instructorA').expect(422);

      expect(body.message).toEqual(['El módulo "Normativa" no tiene archivo']);
    });

    it('borra un módulo y una pregunta del borrador', async () => {
      const extraModule = await createModule(courseId, 'Para borrar');
      const { body: questions } = await call('get', `/courses/${courseId}/questions`, 'instructorA');

      await call('delete', `/courses/${courseId}/modules/${extraModule}`, 'instructorA').expect(204);
      await call('delete', `/courses/${courseId}/questions/${questions[0].id}`, 'instructorA').expect(204);

      const modules = await call('get', `/courses/${courseId}/modules`, 'instructorA').expect(200);
      expect(modules.body.map(({ id }: { id: string }) => id)).toEqual([moduleId]);
      const remaining = await call('get', `/courses/${courseId}/questions`, 'instructorA').expect(200);
      expect(remaining.body).toEqual([]);
    });

    it('edita varias preguntas a la vez y solo reemplaza las opciones que cambiaron', async () => {
      const path = `/courses/${courseId}/questions`;
      const { body: first } = await call('post', path, 'instructorA').send(question).expect(201);
      const { body: second } = await call('post', path, 'instructorA').send(question).expect(201);
      const toInput = ({ id, prompt, options }: QuestionResponse) => ({
        id,
        prompt,
        options: options.map(({ content, isCorrect }) => ({ content, isCorrect })),
      });
      const changedOptions = [
        { content: 'Nueva correcta', isCorrect: true },
        { content: 'Nueva incorrecta', isCorrect: false },
      ];

      const { body } = await call('patch', path, 'instructorA')
        .send({
          questions: [
            { ...toInput(first), prompt: 'Enunciado editado' },
            { ...toInput(second), options: changedOptions },
          ],
        })
        .expect(200);

      expect(body).toEqual([
        { ...first, prompt: 'Enunciado editado' },
        {
          ...second,
          options: changedOptions.map((option) => ({ ...option, id: expect.any(String) })),
        },
      ]);
      await call('patch', path, 'adminA').send({ questions: [toInput(first)] }).expect(403);
      await call('patch', path, 'instructorA')
        .send({ questions: [{ ...toInput(first), id: randomUUID() }] })
        .expect(404);
    });

    it('borrar un módulo con archivo también borra el archivo', async () => {
      await uploadPdf(courseId, moduleId);

      await call('delete', `/courses/${courseId}/modules/${moduleId}`, 'instructorA').expect(204);

      await expect(prisma.resource.count({ where: { moduleId } })).resolves.toBe(0);
    });
  });
});
