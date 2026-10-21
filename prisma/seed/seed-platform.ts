import {
  EntityType,
  Prisma,
  PrismaClient,
  UserRole,
  UserStatus,
} from '../../src/generated/prisma/client';
import { SeedAdmin, SeedData, SeedOrganization, SeedWorkspace } from './seed-data';

type Tx = Prisma.TransactionClient;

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

// Crea o actualiza organizaciones, workspaces y admins. Se puede correr varias veces:
// solo escribe lo que falta o cambió. Todo va en una transacción.
export async function seedPlatform(
  prisma: PrismaClient,
  data: SeedData,
  passHash: string,
): Promise<SeedSummary> {
  const summary: SeedSummary = { created: [], updated: [], unchanged: [] };

  await prisma.$transaction(
    async (tx) => {
      const userIds = new Map<string, string>();
      for (const admin of data.admins) {
        userIds.set(admin.email, await upsertAdminUser(tx, admin, passHash, summary));
      }

      for (const org of data.organizations) {
        const organizationId = await findOrCreateOrganization(tx, org, summary);
        for (const workspace of org.workspaces) {
          await seedWorkspace(tx, organizationId, workspace, userIds, summary);
        }
      }
    },
    { timeout: 30_000 },
  );

  return summary;
}

async function upsertAdminUser(
  tx: Tx,
  admin: SeedAdmin,
  passHash: string,
  summary: SeedSummary,
): Promise<string> {
  const existing = await tx.user.findUnique({
    where: { email: admin.email },
    select: { id: true, rut: true },
  });
  if (existing) {
    if (existing.rut !== admin.rut) {
      throw new SeedConflictError(
        `El usuario ${admin.email} ya existe con otro RUT (${existing.rut}); el archivo dice ${admin.rut}`,
      );
    }
    summary.unchanged.push(`Usuario ${admin.email} (se mantiene su contraseña)`);
    return existing.id;
  }

  const rutOwner = await tx.user.findUnique({ where: { rut: admin.rut }, select: { email: true } });
  if (rutOwner) {
    throw new SeedConflictError(
      `El RUT ${admin.rut} ya pertenece a ${rutOwner.email}; el archivo lo asigna a ${admin.email}`,
    );
  }

  const user = await tx.user.create({
    data: { name: admin.name, email: admin.email, rut: admin.rut, passHash },
    select: { id: true },
  });
  summary.created.push(`Usuario ${admin.email}`);
  return user.id;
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

async function seedWorkspace(
  tx: Tx,
  organizationId: string,
  workspace: SeedWorkspace,
  userIds: Map<string, string>,
  summary: SeedSummary,
): Promise<void> {
  const label = `"${workspace.name}"`;
  let workspaceRow = await tx.workspace.findFirst({
    where: { organizationId, name: workspace.name },
    select: { id: true },
  });
  const workspaceCreated = !workspaceRow;
  if (!workspaceRow) {
    workspaceRow = await tx.workspace.create({
      data: { organizationId, name: workspace.name },
      select: { id: true },
    });
    summary.created.push(`Workspace ${label}`);
  } else {
    summary.unchanged.push(`Workspace ${label}`);
  }
  const workspaceId = workspaceRow.id;

  // Primero los activos: el autor de la auditoría debe ser miembro del workspace.
  const ordered = [...workspace.admins].sort((a, b) => Number(b.active) - Number(a.active));
  const auditAuthor = userIds.get(ordered[0].email)!;
  const audits: { entityType: EntityType; entityId: string; description: string }[] = [];

  if (workspaceCreated) {
    audits.push({
      entityType: EntityType.workspace,
      entityId: workspaceId,
      description: `Workspace ${label} creado ${AUDIT_SUFFIX}`,
    });
  }

  for (const admin of ordered) {
    const userId = userIds.get(admin.email)!;
    const change = admin.active
      ? await activateAdmin(tx, userId, workspaceId)
      : await deactivateAdmin(tx, userId, workspaceId);
    const target = `Admin ${admin.email} en ${label}`;

    if (!change) {
      summary.unchanged.push(admin.active ? target : `${target} (no era miembro, nada que desactivar)`);
      continue;
    }
    (change === 'agregado como admin' ? summary.created : summary.updated).push(`${target}: ${change}`);
    audits.push({
      entityType: EntityType.user,
      entityId: userId,
      description: `Usuario ${admin.email} ${change} ${AUDIT_SUFFIX}`,
    });
  }

  if (audits.length > 0) {
    await tx.auditEvent.createMany({
      data: audits.map((audit) => ({ ...audit, workspaceId, authorUserId: auditAuthor })),
    });
  }
}

// Devuelve el cambio hecho, o null si ya estaba como admin activo.
async function activateAdmin(tx: Tx, userId: string, workspaceId: string): Promise<string | null> {
  const where = { userId_workspaceId: { userId, workspaceId } };
  const membership = await tx.userWorkspace.findUnique({ where, select: { role: true, status: true } });

  if (!membership) {
    await tx.userWorkspace.create({ data: { userId, workspaceId, role: UserRole.admin } });
    return 'agregado como admin';
  }
  if (membership.role === UserRole.admin && membership.status === UserStatus.active) return null;

  await tx.userWorkspace.update({
    where,
    data: { role: UserRole.admin, status: UserStatus.active, deactivatedAt: null },
  });
  return membership.status === UserStatus.active
    ? `cambiado de ${membership.role} a admin`
    : 'reactivado como admin';
}

// Desactiva la membresía sin borrarla (se conserva el historial). null si no había nada que hacer.
async function deactivateAdmin(tx: Tx, userId: string, workspaceId: string): Promise<string | null> {
  const where = { userId_workspaceId: { userId, workspaceId } };
  const membership = await tx.userWorkspace.findUnique({ where, select: { status: true } });
  if (membership?.status !== UserStatus.active) return null;

  await tx.userWorkspace.update({
    where,
    data: { status: UserStatus.inactive, deactivatedAt: new Date() },
  });
  return 'desactivado';
}
