import {
  EntityType,
  Prisma,
  UserRole,
  UserStatus,
} from '../../src/generated/prisma/client';
import {
  SeedData,
  SeedOrganization,
  SeedUser,
  SeedWorkspace,
  SeedWorkspaceAdmin,
} from './seed-data';

export interface SeedSummary {
  created: string[];
  updated: string[];
  unchanged: string[];
}

export class SeedConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedConflictError';
  }
}

const AUDIT_SUFFIX = '(seed de plataforma)';

export type Tx = Prisma.TransactionClient;

export interface PlatformIds {
  userIds: Map<string, string>;
  workspaceIds: Map<SeedWorkspace, string>;
}

export function emptySummary(): SeedSummary {
  return { created: [], updated: [], unchanged: [] };
}

// Crea o actualiza organizaciones, workspaces y admins. Se puede correr varias veces:
// solo escribe lo que falta o cambió.
export async function seedPlatform(
  tx: Tx,
  data: SeedData,
  passHash: string,
  summary: SeedSummary,
): Promise<PlatformIds> {
  const userIds = new Map<string, string>();
  for (const admin of data.admins) {
    userIds.set(admin.email, await upsertUser(tx, admin, passHash, summary));
  }

  const workspaceIds = new Map<SeedWorkspace, string>();
  for (const org of data.organizations) {
    const organizationId = await findOrCreateOrganization(tx, org, summary);
    for (const workspace of org.workspaces) {
      workspaceIds.set(workspace, await seedWorkspace(tx, organizationId, workspace, userIds, summary));
    }
  }
  return { userIds, workspaceIds };
}

export async function upsertUser(
  tx: Tx,
  user: SeedUser,
  passHash: string,
  summary: SeedSummary,
): Promise<string> {
  const existing = await tx.user.findUnique({
    where: { email: user.email },
    select: { id: true, rut: true },
  });
  if (existing) {
    if (existing.rut !== user.rut) {
      throw new SeedConflictError(
        `El usuario ${user.email} ya existe con otro RUT (${existing.rut}); el archivo dice ${user.rut}`,
      );
    }
    summary.unchanged.push(`Usuario ${user.email} (se mantiene su contraseña)`);
    return existing.id;
  }

  const rutOwner = await tx.user.findUnique({ where: { rut: user.rut }, select: { email: true } });
  if (rutOwner) {
    throw new SeedConflictError(
      `El RUT ${user.rut} ya pertenece a ${rutOwner.email}; el archivo lo asigna a ${user.email}`,
    );
  }

  const created = await tx.user.create({
    data: { name: user.name, email: user.email, rut: user.rut, passHash },
    select: { id: true },
  });
  summary.created.push(`Usuario ${user.email}`);
  return created.id;
}

async function findOrCreateOrganization(
  tx: Tx,
  org: SeedOrganization,
  summary: SeedSummary,
): Promise<string> {
  const existing = org.rut
    ? await tx.organization.findUnique({ where: { rut: org.rut }, select: { id: true } })
    : await tx.organization.findFirst({ where: { name: org.name, rut: null }, select: { id: true } });
  if (existing) {
    summary.unchanged.push(`Organización ${org.name}`);
    return existing.id;
  }

  const created = await tx.organization.create({
    data: { name: org.name, rut: org.rut ?? null },
    select: { id: true },
  });
  summary.created.push(`Organización ${org.name}`);
  return created.id;
}

interface MembershipChange {
  kind: 'created' | 'updated';
  description: string;
}

export interface AuditEntry {
  entityType: EntityType;
  entityId: string;
  description: string;
}

async function seedWorkspace(
  tx: Tx,
  organizationId: string,
  workspace: SeedWorkspace,
  userIds: Map<string, string>,
  summary: SeedSummary,
): Promise<string> {
  const { id: workspaceId, created } = await findOrCreateWorkspace(
    tx,
    organizationId,
    workspace.name,
    summary,
  );
  const audits: AuditEntry[] = created ? [workspaceCreatedAudit(workspaceId, workspace.name)] : [];

  for (const admin of workspace.admins) {
    const userId = userIds.get(admin.email)!;
    const audit = await syncAdminMembership(tx, workspaceId, workspace.name, admin, userId, summary);
    if (audit) audits.push(audit);
  }

  await recordAudits(tx, workspaceId, firstActiveAdminId(workspace, userIds), audits);
  return workspaceId;
}

async function findOrCreateWorkspace(
  tx: Tx,
  organizationId: string,
  name: string,
  summary: SeedSummary,
): Promise<{ id: string; created: boolean }> {
  const existing = await tx.workspace.findFirst({
    where: { organizationId, name },
    select: { id: true },
  });
  if (existing) {
    summary.unchanged.push(`Workspace "${name}"`);
    return { id: existing.id, created: false };
  }

  const workspace = await tx.workspace.create({
    data: { organizationId, name },
    select: { id: true },
  });
  summary.created.push(`Workspace "${name}"`);
  return { id: workspace.id, created: true };
}

function workspaceCreatedAudit(workspaceId: string, name: string): AuditEntry {
  return {
    entityType: EntityType.workspace,
    entityId: workspaceId,
    description: `Workspace "${name}" creado ${AUDIT_SUFFIX}`,
  };
}

async function syncAdminMembership(
  tx: Tx,
  workspaceId: string,
  workspaceName: string,
  admin: SeedWorkspaceAdmin,
  userId: string,
  summary: SeedSummary,
): Promise<AuditEntry | null> {
  const target = `Admin ${admin.email} en "${workspaceName}"`;
  const change = admin.active
    ? await activateAdmin(tx, userId, workspaceId)
    : await deactivateAdmin(tx, userId, workspaceId);

  if (!change) {
    summary.unchanged.push(admin.active ? target : `${target} (ya sin acceso)`);
    return null;
  }
  summary[change.kind].push(`${target}: ${change.description}`);
  return {
    entityType: EntityType.user,
    entityId: userId,
    description: `Usuario ${admin.email} ${change.description} ${AUDIT_SUFFIX}`,
  };
}

// El autor debe ser miembro del workspace; la validación asegura que hay al menos un admin activo.
export function firstActiveAdminId(workspace: SeedWorkspace, userIds: Map<string, string>): string {
  const author = workspace.admins.find((admin) => admin.active)!;
  return userIds.get(author.email)!;
}

export async function recordAudits(
  tx: Tx,
  workspaceId: string,
  authorUserId: string,
  audits: AuditEntry[],
): Promise<void> {
  if (audits.length === 0) return;
  await tx.auditEvent.createMany({
    data: audits.map((audit) => ({ ...audit, workspaceId, authorUserId })),
  });
}

// Devuelve el cambio hecho, o null si ya estaba como admin activo.
async function activateAdmin(
  tx: Tx,
  userId: string,
  workspaceId: string,
): Promise<MembershipChange | null> {
  const where = { userId_workspaceId: { userId, workspaceId } };
  const membership = await tx.userWorkspace.findUnique({ where, select: { role: true, status: true } });

  if (!membership) {
    await tx.userWorkspace.create({ data: { userId, workspaceId, role: UserRole.admin } });
    return { kind: 'created', description: 'agregado como admin' };
  }
  if (membership.role === UserRole.admin && membership.status === UserStatus.active) return null;

  await tx.userWorkspace.update({
    where,
    data: { role: UserRole.admin, status: UserStatus.active, deactivatedAt: null },
  });
  const description =
    membership.status === UserStatus.active
      ? `cambiado de ${membership.role} a admin`
      : 'reactivado como admin';
  return { kind: 'updated', description };
}

// Desactiva sin borrar, para conservar el historial. null si no había nada que hacer.
async function deactivateAdmin(
  tx: Tx,
  userId: string,
  workspaceId: string,
): Promise<MembershipChange | null> {
  const where = { userId_workspaceId: { userId, workspaceId } };
  const membership = await tx.userWorkspace.findUnique({ where, select: { status: true } });
  if (membership?.status !== UserStatus.active) return null;

  await tx.userWorkspace.update({
    where,
    data: { status: UserStatus.inactive, deactivatedAt: new Date() },
  });
  return { kind: 'updated', description: 'desactivado' };
}
