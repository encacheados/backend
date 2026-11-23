import { EntityType, Prisma } from '../../generated/prisma/client';

export interface AuditEntry {
  workspaceId: string;
  authorUserId: string;
  entityType: EntityType;
  entityId: string;
  description: string;
}

export async function recordAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  await tx.auditEvent.create({ data: entry });
}

export async function recordAudits(tx: Prisma.TransactionClient, entries: AuditEntry[]): Promise<void> {
  await tx.auditEvent.createMany({ data: entries });
}
