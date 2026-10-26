import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { TeamsService } from './teams.service';

describe('TeamsService', () => {
  let service: TeamsService;
  const tenantPrisma = { team: { findMany: jest.fn() } };

  const dueAt = new Date('2026-10-20T23:59:00Z');
  const onTime = { status: 'completed', completedAt: new Date('2026-10-19T12:00:00Z'), dueAt };
  const late = { status: 'completed', completedAt: new Date('2026-10-21T12:00:00Z'), dueAt };
  const unfinished = { status: 'in_progress', completedAt: null, dueAt };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [TeamsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(TeamsService);
  });

  describe('getCompliance', () => {
    it('devuelve el cumplimiento de cada equipo con su id y nombre', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([
        { id: 'team-sales', name: 'Ventas', assignments: [onTime, onTime, onTime, late] },
        { id: 'team-people', name: 'Personas', assignments: [onTime, unfinished] },
      ]);

      await expect(service.getCompliance()).resolves.toEqual([
        { teamId: 'team-sales', teamName: 'Ventas', compliancePercentage: 75 },
        { teamId: 'team-people', teamName: 'Personas', compliancePercentage: 50 },
      ]);
    });

    it('trae solo las asignaciones con plazo vencido de cada equipo', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await service.getCompliance();
      expect(tenantPrisma.team.findMany).toHaveBeenCalledWith({
        select: {
          id: true,
          name: true,
          assignments: {
            where: { dueAt: { lt: expect.any(Date) } },
            select: { status: true, completedAt: true, dueAt: true },
          },
        },
      });
    });

    it('usa la fecha actual como corte en cada llamada', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);
      const before = Date.now();

      await service.getCompliance();
      const { lt } = tenantPrisma.team.findMany.mock.calls[0][0].select.assignments.where.dueAt;
      expect(lt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('devuelve null para un equipo sin asignaciones vencidas', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([
        { id: 'team-admin', name: 'Administración', assignments: [] },
      ]);

      await expect(service.getCompliance()).resolves.toEqual([
        { teamId: 'team-admin', teamName: 'Administración', compliancePercentage: null },
      ]);
    });

    it('devuelve una lista vacía si el workspace no tiene equipos', async () => {
      tenantPrisma.team.findMany.mockResolvedValue([]);

      await expect(service.getCompliance()).resolves.toEqual([]);
    });
  });
});
