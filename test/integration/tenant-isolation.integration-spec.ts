import { ForbiddenException } from '@nestjs/common';
import { runWithTenantStore } from '../../src/common/tenant/tenant-context';
import { Prisma } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaClient, createTenantPrisma } from '../../src/prisma/tenant-prisma';
import {
  TenantFixtures,
  createTenantFixtures,
  deleteTenantFixtures,
} from '../support/tenant-fixtures';

// Requiere Postgres con las migraciones aplicadas (npm run db:up && npm run db:deploy).
describe('Aislamiento entre workspaces (integración con DB)', () => {
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaClient;
  let data: TenantFixtures;

  // Prisma ejecuta la query recién en el await, así que el await tiene que ocurrir dentro del contexto.
  const inWorkspaceA = <T>(callback: () => Promise<T>) =>
    runWithTenantStore({ workspaceId: data.workspaceA }, async () => await callback());

  beforeAll(async () => {
    prisma = new PrismaService();
    tenantPrisma = createTenantPrisma(prisma);
    data = await createTenantFixtures(prisma);
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await prisma.$disconnect();
  });

  it('findMany solo devuelve filas del workspace actual', async () => {
    const teams = await inWorkspaceA(() =>
      tenantPrisma.team.findMany({
        where: { id: { in: [data.teamA, data.teamB] } },
        select: { id: true },
      }),
    );

    expect(teams).toEqual([{ id: data.teamA }]);
  });

  it('findUnique no encuentra una fila de otro workspace aunque se pida por id', async () => {
    await expect(
      inWorkspaceA(() => tenantPrisma.team.findUnique({ where: { id: data.teamB } })),
    ).resolves.toBeNull();
  });

  it('updateMany y deleteMany no tocan filas de otro workspace', async () => {
    const where = { id: data.teamB };

    await expect(
      inWorkspaceA(() => tenantPrisma.team.updateMany({ where, data: { name: 'Hackeado' } })),
    ).resolves.toEqual({ count: 0 });
    await expect(inWorkspaceA(() => tenantPrisma.team.deleteMany({ where }))).resolves.toEqual({
      count: 0,
    });
    await expect(prisma.team.findUnique({ where })).resolves.toMatchObject({ name: 'Equipo' });
  });

  it('create guarda la fila en el workspace actual', async () => {
    const team = await inWorkspaceA(() =>
      tenantPrisma.team.create({ data: { name: 'Nuevo' } as Prisma.TeamUncheckedCreateInput }),
    );

    expect(team.workspaceId).toBe(data.workspaceA);
  });

  it('create rechaza escribir en otro workspace', async () => {
    await expect(
      inWorkspaceA(() =>
        tenantPrisma.team.create({ data: { name: 'Intruso', workspaceId: data.workspaceB } }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('filtra también dentro de una transacción', async () => {
    const teams = await inWorkspaceA(() =>
      tenantPrisma.$transaction((tx) =>
        tx.team.findMany({ where: { id: { in: [data.teamA, data.teamB] } }, select: { id: true } }),
      ),
    );

    expect(teams).toEqual([{ id: data.teamA }]);
  });

  it('falla si se consulta un modelo con tenant sin workspace en el contexto', async () => {
    await expect(async () => tenantPrisma.team.findMany()).rejects.toThrow('sin workspace');
  });

  it('no filtra los modelos sin tenant', async () => {
    await expect(tenantPrisma.user.findUnique({ where: { id: data.adminA } })).resolves.toMatchObject(
      { id: data.adminA },
    );
  });
});
