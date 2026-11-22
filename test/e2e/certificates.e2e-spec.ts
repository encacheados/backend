import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CertificateList } from '../../src/certificates/certificate.response';
import { MAX_CERTIFICATES_PER_ZIP } from '../../src/certificates/certificate-zip';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  TenantFixtures,
  createTenantFixtures,
  deleteTenantFixtures,
  randomUserData,
} from '../support/tenant-fixtures';

interface Learner {
  id: string;
  token: string;
}

interface CertifiedLearner {
  learner: Learner;
  teamId: string;
  courseId: string;
  courseTitle: string;
}

type Method = 'get' | 'post' | 'patch';

describe('Certificados (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let data: TenantFixtures;
  let adminToken: string;

  const callIn = (workspaceId: string, method: Method, path: string, token: string) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', token)
      .set('X-Workspace-Id', workspaceId);

  const call = (method: Method, path: string, token = adminToken) =>
    callIn(data.workspaceA, method, path, token);

  const parseBinary = (
    res: request.Response,
    callback: (error: Error | null, body: Buffer) => void,
  ) => {
    const stream = res as unknown as NodeJS.ReadableStream;
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => callback(null, Buffer.concat(chunks)));
  };

  const createCollaborator = async (): Promise<Learner> => {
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

  const createPublishedCourse = async () => {
    const title = `Curso ${randomUserData().name}`;
    const course = await prisma.course.create({
      data: {
        title,
        workspaceId: data.workspaceA,
        versions: {
          create: {
            status: 'published',
            publishedAt: new Date(),
            modules: { create: [{ title: 'Módulo 1', position: 1 }] },
          },
        },
      },
      select: { id: true, versions: { select: { modules: { select: { id: true } } } } },
    });
    return { courseId: course.id, title, moduleId: course.versions[0].modules[0].id };
  };

  const completeNewCourse = async (learner: Learner, teamId: string) => {
    const course = await createPublishedCourse();
    await call('post', '/assignments').send({ courseId: course.courseId, teamId }).expect(201);
    await call(
      'post',
      `/me/courses/${course.courseId}/modules/${course.moduleId}/complete`,
      learner.token,
    ).expect(200);
    return course;
  };

  const certifyNewLearner = async (): Promise<CertifiedLearner> => {
    const learner = await createCollaborator();
    const teamId = await createTeam([learner.id]);
    const course = await completeNewCourse(learner, teamId);
    return { learner, teamId, courseId: course.courseId, courseTitle: course.title };
  };

  const listCertificates = async (token: string): Promise<CertificateList> =>
    (await call('get', '/me/certificates', token).expect(200)).body;

  const findCertificateId = async (userId: string) =>
    (await prisma.certificate.findFirstOrThrow({ where: { userId }, select: { id: true } })).id;

  const downloadOne = (certificateId: string, token: string) =>
    call('get', `/me/certificates/${certificateId}/download`, token)
      .buffer(true)
      .parse(parseBinary);

  const downloadZip = (certificateIds: unknown, token: string) =>
    call('post', '/me/certificates/download', token)
      .send({ certificateIds })
      .buffer(true)
      .parse(parseBinary);

  const countZipEntries = (zip: Buffer) => zip.toString('latin1').split('PK\x03\x04').length - 1;

  const toFileName = (title: string) => `${title.toLowerCase().replace(/\s+/g, '-')}.pdf`;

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

  describe('emisión y listado', () => {
    it('completar un curso emite un certificado y el listado lo muestra', async () => {
      const { learner, courseId, courseTitle } = await certifyNewLearner();
      const assignment = await prisma.courseAssignment.findFirstOrThrow({
        where: { userId: learner.id, courseVersion: { courseId } },
        select: { completedAt: true },
      });

      const body = await listCertificates(learner.token);

      expect(body).toEqual({
        certificates: [
          {
            id: expect.any(String),
            courseId,
            courseTitle,
            issuedAt: assignment.completedAt?.toISOString(),
            fileName: toFileName(courseTitle),
          },
        ],
        total: 1,
      });
    });

    it('lista del más reciente al más antiguo y respeta la paginación', async () => {
      const { learner, teamId, courseTitle: first } = await certifyNewLearner();
      const { title: second } = await completeNewCourse(learner, teamId);

      const all = await listCertificates(learner.token);
      const { body: page } = await call('get', '/me/certificates?skip=1&take=1', learner.token).expect(
        200,
      );

      expect(all.certificates.map(({ courseTitle }) => courseTitle)).toEqual([second, first]);
      expect(page).toEqual({ certificates: [expect.objectContaining({ courseTitle: first })], total: 2 });
    });

    it('un usuario sin cursos completados recibe una lista vacía', async () => {
      const learner = await createCollaborator();

      await expect(listCertificates(learner.token)).resolves.toEqual({ certificates: [], total: 0 });
    });
  });

  describe('descarga de un certificado', () => {
    it('devuelve el PDF como adjunto con el nombre del curso', async () => {
      const { learner, courseTitle } = await certifyNewLearner();
      const certificateId = await findCertificateId(learner.id);

      const response = await downloadOne(certificateId, learner.token).expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toBe(
        `attachment; filename*=UTF-8''${toFileName(courseTitle)}`,
      );
      expect((response.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('el certificado de otro usuario da 404', async () => {
      const owner = await certifyNewLearner();
      const other = await createCollaborator();
      const certificateId = await findCertificateId(owner.learner.id);

      await downloadOne(certificateId, other.token).expect(404);
    });

    it('el certificado de otro workspace da 404', async () => {
      const { learner } = await certifyNewLearner();
      const certificateId = await findCertificateId(learner.id);
      const adminBToken = `Bearer ${await app.get(JwtService).signAsync({ sub: data.adminB })}`;

      await callIn(data.workspaceB, 'get', `/me/certificates/${certificateId}/download`, adminBToken).expect(
        404,
      );
    });

    it('un id que no es UUID da 400', async () => {
      const learner = await createCollaborator();

      await call('get', '/me/certificates/no-es-uuid/download', learner.token).expect(400);
    });

    it('un usuario revocado sigue viendo y descargando sus certificados', async () => {
      const { learner, teamId } = await certifyNewLearner();
      await call('patch', '/teams/remove-members')
        .send({ teamId, membersIds: [learner.id] })
        .expect(200);
      const certificateId = await findCertificateId(learner.id);

      await expect(listCertificates(learner.token)).resolves.toMatchObject({ total: 1 });
      await downloadOne(certificateId, learner.token).expect(200);
    });
  });

  describe('descarga en ZIP', () => {
    it('una lista vacía da 400', async () => {
      const learner = await createCollaborator();

      await downloadZip([], learner.token).expect(400);
    });

    it(`más de ${MAX_CERTIFICATES_PER_ZIP} ids da 400`, async () => {
      const learner = await createCollaborator();
      const ids = Array.from({ length: MAX_CERTIFICATES_PER_ZIP + 1 }, () => randomUUID());

      await downloadZip(ids, learner.token).expect(400);
    });

    it('si alguno no es propio da 404', async () => {
      const { learner } = await certifyNewLearner();
      const certificateId = await findCertificateId(learner.id);

      await downloadZip([certificateId, randomUUID()], learner.token).expect(404);
    });

    it('trae un PDF por certificado pedido', async () => {
      const { learner, teamId, courseTitle: first } = await certifyNewLearner();
      const { title: second } = await completeNewCourse(learner, teamId);
      const certificates = await prisma.certificate.findMany({
        where: { userId: learner.id },
        select: { id: true },
      });

      const response = await downloadZip(
        certificates.map(({ id }) => id),
        learner.token,
      ).expect(200);
      const zip = response.body as Buffer;

      expect(response.headers['content-type']).toBe('application/zip');
      expect(response.headers['content-disposition']).toBe(
        "attachment; filename*=UTF-8''certificados.zip",
      );
      expect(countZipEntries(zip)).toBe(2);
      expect(zip.toString('latin1')).toContain(toFileName(first));
      expect(zip.toString('latin1')).toContain(toFileName(second));
    });
  });
});
