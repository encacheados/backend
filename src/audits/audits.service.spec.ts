import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { AuditsService } from './audits.service';

describe('AuditsService', () => {
  let service: AuditsService;
  const tenantPrisma = {
    $transaction: jest.fn(),
    complianceAudit: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
  };

  const auditorId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const auditId = '6f1c2a4e-1b2c-4d5e-8f90-123456789abc';
  const capturedAt = new Date('2026-11-21T18:30:00Z');
  const north = { teamId: 'team-north', teamName: 'Cuadrilla Norte' };
  const south = { teamId: 'team-south', teamName: 'Cuadrilla Sur' };
  const safety = { courseId: 'course-safety', courseTitle: 'Seguridad en obra' };
  const firstAid = { courseId: 'course-aid', courseTitle: 'Primeros auxilios' };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [AuditsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(AuditsService);
  });

  describe('listForAuditor', () => {
    const query = { skip: 20, take: 10 };

    beforeEach(() => {
      tenantPrisma.complianceAudit.findMany.mockReturnValue('findMany');
      tenantPrisma.complianceAudit.count.mockReturnValue('count');
    });

    it('filtra por auditor, pagina y ordena de la más reciente a la más antigua', async () => {
      tenantPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.listForAuditor(auditorId, query);

      expect(tenantPrisma.complianceAudit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { auditorId },
          orderBy: [{ capturedAt: 'desc' }, { id: 'asc' }],
          skip: 20,
          take: 10,
        }),
      );
      expect(tenantPrisma.complianceAudit.count).toHaveBeenCalledWith({ where: { auditorId } });
      expect(tenantPrisma.$transaction).toHaveBeenCalledWith(['findMany', 'count']);
    });

    it('responde una lista vacía con total 0 si no hay auditorías', async () => {
      tenantPrisma.$transaction.mockResolvedValue([[], 0]);

      await expect(service.listForAuditor(auditorId, query)).resolves.toEqual({
        audits: [],
        total: 0,
      });
    });

    it('resume cursos y equipos sin repetir, ordenados por nombre', async () => {
      const targets = [
        { ...south, ...safety },
        { ...north, ...safety },
        { ...north, ...firstAid },
      ];
      tenantPrisma.$transaction.mockResolvedValue([[{ id: auditId, capturedAt, targets }], 1]);

      await expect(service.listForAuditor(auditorId, query)).resolves.toEqual({
        audits: [
          {
            id: auditId,
            capturedAt,
            courses: [
              { id: firstAid.courseId, title: firstAid.courseTitle },
              { id: safety.courseId, title: safety.courseTitle },
            ],
            teams: [
              { id: north.teamId, name: north.teamName },
              { id: south.teamId, name: south.teamName },
            ],
          },
        ],
        total: 1,
      });
    });
  });

  describe('findForAuditor', () => {
    const counts = (assigned: number, onTime: number, late: number, overdue: number, inProgress: number) => ({
      assigned,
      completedOnTime: onTime,
      completedLate: late,
      overdueIncomplete: overdue,
      inProgress,
    });
    const dueAt = new Date('2026-12-15T20:00:00Z');

    it('busca la auditoría por id y por auditor', async () => {
      tenantPrisma.complianceAudit.findFirst.mockResolvedValue({ id: auditId, capturedAt, targets: [] });

      await service.findForAuditor(auditorId, auditId);

      expect(tenantPrisma.complianceAudit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: auditId, auditorId } }),
      );
    });

    it('devuelve los valores guardados por par y su suma como agregado', async () => {
      tenantPrisma.complianceAudit.findFirst.mockResolvedValue({
        id: auditId,
        capturedAt,
        uniqueMemberCount: 8,
        targets: [
          { ...north, ...safety, courseVersionId: 'version-1', dueAt, ...counts(5, 3, 0, 1, 1) },
          { ...south, ...safety, courseVersionId: 'version-1', dueAt: null, ...counts(4, 1, 1, 0, 2) },
        ],
      });

      await expect(service.findForAuditor(auditorId, auditId)).resolves.toEqual({
        id: auditId,
        capturedAt,
        aggregate: {
          uniqueMemberCount: 8,
          summary: { assigned: 9, completedOnTime: 4, completedLate: 1, overdueIncomplete: 1, active: 3 },
          compliancePercentage: 44,
        },
        targets: [
          {
            team: { id: north.teamId, name: north.teamName },
            course: { id: safety.courseId, title: safety.courseTitle, courseVersionId: 'version-1' },
            dueAt,
            summary: { assigned: 5, completedOnTime: 3, completedLate: 0, overdueIncomplete: 1, active: 1 },
            compliancePercentage: 60,
          },
          {
            team: { id: south.teamId, name: south.teamName },
            course: { id: safety.courseId, title: safety.courseTitle, courseVersionId: 'version-1' },
            dueAt: null,
            summary: { assigned: 4, completedOnTime: 1, completedLate: 1, overdueIncomplete: 0, active: 2 },
            compliancePercentage: 25,
          },
        ],
      });
    });

    it('deja el cumplimiento en null si no hay asignaciones', async () => {
      tenantPrisma.complianceAudit.findFirst.mockResolvedValue({
        id: auditId,
        capturedAt,
        targets: [{ ...north, ...safety, courseVersionId: 'version-1', dueAt, ...counts(0, 0, 0, 0, 0) }],
      });

      const detail = await service.findForAuditor(auditorId, auditId);

      expect(detail.aggregate.compliancePercentage).toBeNull();
      expect(detail.targets[0].compliancePercentage).toBeNull();
    });

    it('responde 404 si no existe, es de otro workspace o de otro auditor', async () => {
      tenantPrisma.complianceAudit.findFirst.mockResolvedValue(null);

      await expect(service.findForAuditor(auditorId, auditId)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
