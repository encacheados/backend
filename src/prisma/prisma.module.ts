import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { PrismaExceptionFilter } from './prisma-exception.filter';
import { PrismaService } from './prisma.service';
import { TENANT_PRISMA, createTenantPrisma } from './tenant-prisma';

@Module({
  providers: [
    PrismaService,
    { provide: TENANT_PRISMA, useFactory: createTenantPrisma, inject: [PrismaService] },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
  exports: [PrismaService, TENANT_PRISMA],
})
export class PrismaModule {}
