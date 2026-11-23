import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TENANT_PRISMA } from '../prisma/tenant-prisma';
import { CollaboratorMetricsService } from './collaborator-metrics.service';
import { MeMetricsService } from './me-metrics.service';

describe('CollaboratorMetricsService', () => {
  let service: CollaboratorMetricsService;
  const tenantPrisma = { userWorkspace: { findFirst: jest.fn() } };
  const meMetrics = { summarizeForUser: jest.fn() };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const metrics = {
    summary: { assigned: 1, completed: 0, overdueIncomplete: 0, active: 1 },
    courses: [{ courseId: 'course-1', title: 'Curso 1' }],
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    meMetrics.summarizeForUser.mockResolvedValue(metrics);
    const moduleRef = await Test.createTestingModule({
      providers: [
        CollaboratorMetricsService,
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: MeMetricsService, useValue: meMetrics },
      ],
    }).compile();
    service = moduleRef.get(CollaboratorMetricsService);
  });

  it('responde 404 si la persona no es colaboradora del workspace', async () => {
    tenantPrisma.userWorkspace.findFirst.mockResolvedValue(null);

    await expect(service.summarize(userId)).rejects.toThrow(NotFoundException);
    expect(tenantPrisma.userWorkspace.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId, role: 'collaborator' } }),
    );
    expect(meMetrics.summarizeForUser).not.toHaveBeenCalled();
  });

  it('suma la persona y sus equipos actuales a las métricas personales', async () => {
    tenantPrisma.userWorkspace.findFirst.mockResolvedValue({
      status: 'inactive',
      user: { id: userId, name: 'Ana Rojas' },
      teamMemberships: [{ team: { id: 'team-north', name: 'Cuadrilla Norte' } }],
    });

    await expect(service.summarize(userId)).resolves.toEqual({
      member: {
        id: userId,
        name: 'Ana Rojas',
        status: 'inactive',
        teams: [{ id: 'team-north', name: 'Cuadrilla Norte' }],
      },
      ...metrics,
    });
    expect(meMetrics.summarizeForUser).toHaveBeenCalledWith(userId);
  });
});
