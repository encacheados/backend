import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CertificatesService } from './certificates.service';

describe('CertificatesService', () => {
  let service: CertificatesService;
  const tenantPrisma = {
    $transaction: jest.fn(),
    certificate: { findMany: jest.fn(), count: jest.fn() },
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
});
