import { ConflictException } from '@nestjs/common';
import { EntityType, Prisma } from '../../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../../prisma/prisma-errors';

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

export function nextPosition(max: number | null): number {
  return (max ?? 0) + 1;
}

export async function withConcurrentChange<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
      throw new ConflictException('Otro cambio ocurrió al mismo tiempo, reintenta');
    }
    throw error;
  }
}
