import { ForbiddenException } from '@nestjs/common';
import { runWithTenantStore } from '../common/tenant/tenant-context';
import { PrismaService } from './prisma.service';
import { createTenantPrisma, scopeArgs, scopeTenantQuery, tenantExtension } from './tenant-prisma';

const WS = 'ws-1';

describe('scopeArgs', () => {
  it.each(['findMany', 'findFirst', 'findUnique', 'count', 'updateMany', 'delete', 'deleteMany'])(
    'agrega workspaceId al where en %s',
    (operation) => {
      expect(scopeArgs(operation, { where: { id: 'x' } }, WS)).toEqual({
        where: { id: 'x', workspaceId: WS },
      });
    },
  );

  it('agrega el where aunque la consulta no traiga uno', () => {
    expect(scopeArgs('findMany', undefined, WS)).toEqual({ where: { workspaceId: WS } });
  });

  it('reemplaza un workspaceId distinto en el where por el del contexto', () => {
    expect(scopeArgs('findMany', { where: { workspaceId: 'otro' } }, WS)).toEqual({
      where: { workspaceId: WS },
    });
  });

  it('inyecta workspaceId en create', () => {
    expect(scopeArgs('create', { data: { name: 'Equipo' } }, WS)).toEqual({
      data: { name: 'Equipo', workspaceId: WS },
    });
  });

  it('inyecta workspaceId en cada fila de createMany', () => {
    expect(scopeArgs('createMany', { data: [{ name: 'A' }, { name: 'B' }] }, WS)).toEqual({
      data: [
        { name: 'A', workspaceId: WS },
        { name: 'B', workspaceId: WS },
      ],
    });
  });

  it('acepta un create con el mismo workspaceId', () => {
    expect(scopeArgs('create', { data: { workspaceId: WS } }, WS)).toEqual({
      data: { workspaceId: WS },
    });
  });

  it('filtra el where e inyecta workspaceId en el create de upsert', () => {
    expect(
      scopeArgs('upsert', { where: { id: 'x' }, create: { name: 'A' }, update: { name: 'B' } }, WS),
    ).toEqual({
      where: { id: 'x', workspaceId: WS },
      create: { name: 'A', workspaceId: WS },
      update: { name: 'B' },
    });
  });

  it.each([
    ['create', { data: { workspaceId: 'otro' } }],
    ['createMany', { data: [{ workspaceId: 'otro' }] }],
    ['update', { where: { id: 'x' }, data: { workspaceId: 'otro' } }],
    ['upsert', { where: { id: 'x' }, create: {}, update: { workspaceId: 'otro' } }],
  ])('responde 403 si %s intenta escribir en otro workspace', (operation, args) => {
    expect(() => scopeArgs(operation, args, WS)).toThrow(ForbiddenException);
  });

  it('rechaza operaciones que no sabe filtrar', () => {
    expect(() => scopeArgs('findRaw', {}, WS)).toThrow('no soportada');
  });
});

describe('scopeTenantQuery', () => {
  const query = jest.fn((args: unknown) => Promise.resolve(args));

  beforeEach(() => query.mockClear());

  it('no toca las consultas a modelos sin tenant', async () => {
    const args = { where: { id: 'u1' } };

    await scopeTenantQuery({ model: 'User', operation: 'findUnique', args, query });

    expect(query).toHaveBeenCalledWith(args);
  });

  it('filtra por el workspace del contexto en modelos con tenant', async () => {
    await runWithTenantStore({ workspaceId: WS }, () =>
      scopeTenantQuery({ model: 'Course', operation: 'findMany', args: {}, query }),
    );

    expect(query).toHaveBeenCalledWith({ where: { workspaceId: WS } });
  });

  it.each([
    ['sin contexto', undefined],
    ['con workspace sin validar', { requestedWorkspaceId: WS }],
  ])('falla %s', (_case, store) => {
    const run = () => scopeTenantQuery({ model: 'Team', operation: 'findMany', args: {}, query });

    expect(() => (store ? runWithTenantStore(store, run) : run())).toThrow('sin workspace');
    expect(query).not.toHaveBeenCalled();
  });
});

describe('createTenantPrisma', () => {
  it('extiende el cliente base con el filtro de tenant', () => {
    const extended = {};
    const prisma = { $extends: jest.fn().mockReturnValue(extended) };

    expect(createTenantPrisma(prisma as unknown as PrismaService)).toBe(extended);
    expect(prisma.$extends).toHaveBeenCalledWith(tenantExtension);
  });
});
