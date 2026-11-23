import { ConflictException } from '@nestjs/common';
import { PrismaErrorCode, isPrismaError } from '../../prisma/prisma-errors';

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
