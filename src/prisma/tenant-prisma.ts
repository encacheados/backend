import { ForbiddenException, Inject } from '@nestjs/common';
import { getCurrentWorkspaceId } from '../common/tenant/tenant-context';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { PrismaService } from './prisma.service';

// Modelos con columna workspace_id propia. Los que llegan al workspace por una
// relación (CourseVersion, Module, ...) aún no se filtran.
export const TENANT_MODELS: ReadonlySet<string> = new Set([
  'UserWorkspace',
  'Team',
  'TeamUser',
  'AuditEvent',
  'Course',
  'CourseAssignment',
]);

type Args = Record<string, any>;

const WHERE_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);
const CREATE_OPERATIONS = new Set(['create', 'createMany', 'createManyAndReturn']);
const UPDATE_OPERATIONS = new Set(['update', 'updateMany', 'updateManyAndReturn']);

export function scopeArgs(operation: string, args: Args | undefined, workspaceId: string): Args {
  if (!WHERE_OPERATIONS.has(operation) && !CREATE_OPERATIONS.has(operation)) {
    throw new Error(`Operación ${operation} no soportada en un modelo con tenant`);
  }

  const scoped: Args = { ...args };
  if (WHERE_OPERATIONS.has(operation)) {
    scoped.where = { ...args?.where, workspaceId };
  }
  if (CREATE_OPERATIONS.has(operation)) {
    scoped.data = Array.isArray(args?.data)
      ? args.data.map((data: Args) => withWorkspace(data, workspaceId))
      : withWorkspace(args?.data, workspaceId);
  }
  if (UPDATE_OPERATIONS.has(operation)) {
    assertSameWorkspace(args?.data, workspaceId);
  }
  if (operation === 'upsert') {
    scoped.create = withWorkspace(args?.create, workspaceId);
    assertSameWorkspace(args?.update, workspaceId);
  }
  return scoped;
}

function withWorkspace(data: Args | undefined, workspaceId: string): Args {
  assertSameWorkspace(data, workspaceId);
  return { ...data, workspaceId };
}

function assertSameWorkspace(data: Args | undefined, workspaceId: string): void {
  if (data?.workspaceId !== undefined && data.workspaceId !== workspaceId) {
    throw new ForbiddenException('No se puede escribir en otro workspace');
  }
}

interface QueryParams {
  model?: string;
  operation: string;
  args: any;
  query: (args: any) => Promise<unknown>;
}

export function scopeTenantQuery({ model, operation, args, query }: QueryParams): Promise<unknown> {
  if (!model || !TENANT_MODELS.has(model)) return query(args);

  const workspaceId = getCurrentWorkspaceId();
  if (!workspaceId) {
    throw new Error(`Consulta a ${model} sin workspace validado en el contexto`);
  }
  return query(scopeArgs(operation, args, workspaceId));
}

export const tenantExtension = Prisma.defineExtension({
  name: 'tenant',
  query: { $allModels: { $allOperations: scopeTenantQuery } },
});

export const TENANT_PRISMA = Symbol('TENANT_PRISMA');

// La extensión solo reescribe argumentos, así que la API es la de PrismaClient.
// El cast evita que los tipos del cliente extendido no calcen con Prisma.TransactionClient.
export type TenantPrismaClient = PrismaClient;

export function createTenantPrisma(prisma: PrismaService): TenantPrismaClient {
  return prisma.$extends(tenantExtension) as unknown as TenantPrismaClient;
}

export const InjectTenantPrisma = () => Inject(TENANT_PRISMA);
