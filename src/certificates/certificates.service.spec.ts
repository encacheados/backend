import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { renderCertificatePdf } from './certificate-pdf.renderer';
import { CertificatesService } from './certificates.service';

jest.mock('./certificate-pdf.renderer');

describe('CertificatesService', () => {
  let service: CertificatesService;
  const tenantPrisma = {
    $transaction: jest.fn(),
    certificate: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
    workspace: { findUniqueOrThrow: jest.fn() },
  };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const query = { skip: 20, take: 10 };
  const row = {
    id: '6f1c2a4e-1b2c-4d5e-8f90-123456789abc',
    courseId: '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b',
    courseTitle: 'Inducción a Seguridad',
    issuedAt: new Date('2026-10-25T12:00:00Z'),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.certificate.findMany.mockReturnValue('findMany');
    tenantPrisma.certificate.count.mockReturnValue('count');
    tenantPrisma.$transaction.mockResolvedValue([[row], 21]);
    const moduleRef = await Test.createTestingModule({
      providers: [CertificatesService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(CertificatesService);
  });

  it('devuelve los certificados con su nombre de archivo y el total', async () => {
    await expect(service.listForUser(userId, query)).resolves.toEqual({
      certificates: [{ ...row, fileName: 'induccion-a-seguridad.pdf' }],
      total: 21,
    });
  });

  it('filtra por usuario, pagina y ordena del más reciente al más antiguo', async () => {
    await service.listForUser(userId, query);

    expect(tenantPrisma.certificate.findMany).toHaveBeenCalledWith({
      where: { userId },
      select: { id: true, courseId: true, courseTitle: true, issuedAt: true },
      orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
      skip: 20,
      take: 10,
    });
    expect(tenantPrisma.certificate.count).toHaveBeenCalledWith({ where: { userId } });
    expect(tenantPrisma.$transaction).toHaveBeenCalledWith(['findMany', 'count']);
  });

  describe('downloadForUser', () => {
    const certificateId = row.id;
    const certificate = {
      id: certificateId,
      workspaceId: 'ws-1',
      holderName: 'Ana Pérez',
      courseTitle: 'Inducción a Seguridad',
      issuedAt: row.issuedAt,
    };
    const pdf = Buffer.from('%PDF-1.3');

    beforeEach(() => {
      tenantPrisma.certificate.findFirst.mockResolvedValue(certificate);
      tenantPrisma.workspace.findUniqueOrThrow.mockResolvedValue({ name: 'Operaciones' });
      jest.mocked(renderCertificatePdf).mockResolvedValue(pdf);
    });

    it('busca el certificado por id y por usuario', async () => {
      await service.downloadForUser(userId, certificateId);

      expect(tenantPrisma.certificate.findFirst).toHaveBeenCalledWith({
        where: { id: certificateId, userId },
        select: { id: true, workspaceId: true, holderName: true, courseTitle: true, issuedAt: true },
      });
    });

    it('genera el PDF con los datos copiados al emitir y el nombre del workspace', async () => {
      await service.downloadForUser(userId, certificateId);

      expect(tenantPrisma.workspace.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: 'ws-1' },
        select: { name: true },
      });
      expect(renderCertificatePdf).toHaveBeenCalledWith({
        certificateId,
        holderName: 'Ana Pérez',
        courseTitle: 'Inducción a Seguridad',
        workspaceName: 'Operaciones',
        issuedAt: row.issuedAt,
      });
    });

    it('devuelve el PDF con un nombre de archivo seguro', async () => {
      await expect(service.downloadForUser(userId, certificateId)).resolves.toEqual({
        fileName: 'induccion-a-seguridad.pdf',
        content: pdf,
      });
    });

    it('responde 404 si el certificado no existe o es de otra persona', async () => {
      tenantPrisma.certificate.findFirst.mockResolvedValue(null);

      await expect(service.downloadForUser(userId, certificateId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(renderCertificatePdf).not.toHaveBeenCalled();
    });
  });

  describe('downloadManyForUser', () => {
    const ids = ['6f1c2a4e-1b2c-4d5e-8f90-123456789abc', '7a2d3b5f-2c3d-4e6f-9a01-23456789abcd'];
    const certificates = ids.map((id) => ({
      id,
      workspaceId: 'ws-1',
      holderName: 'Ana Pérez',
      courseTitle: 'Inducción',
      issuedAt: row.issuedAt,
    }));

    beforeEach(() => {
      tenantPrisma.certificate.findMany.mockResolvedValue(certificates);
      tenantPrisma.workspace.findUniqueOrThrow.mockResolvedValue({ name: 'Operaciones' });
      jest
        .mocked(renderCertificatePdf)
        .mockImplementation(({ certificateId }) => Promise.resolve(Buffer.from(certificateId)));
    });

    it('busca solo certificados propios entre los pedidos', async () => {
      await service.downloadManyForUser(userId, ids);

      expect(tenantPrisma.certificate.findMany).toHaveBeenCalledWith({
        where: { id: { in: ids }, userId },
        select: { id: true, workspaceId: true, holderName: true, courseTitle: true, issuedAt: true },
        orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
      });
    });

    it('genera un PDF por certificado y numera los nombres repetidos', async () => {
      await expect(service.downloadManyForUser(userId, ids)).resolves.toEqual([
        { fileName: 'induccion.pdf', content: Buffer.from(ids[0]) },
        { fileName: 'induccion-2.pdf', content: Buffer.from(ids[1]) },
      ]);
      expect(tenantPrisma.workspace.findUniqueOrThrow).toHaveBeenCalledTimes(1);
    });

    it('responde 404 si falta alguno, sin generar ningún PDF', async () => {
      tenantPrisma.certificate.findMany.mockResolvedValue([certificates[0]]);

      await expect(service.downloadManyForUser(userId, ids)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(renderCertificatePdf).not.toHaveBeenCalled();
    });
  });
});
