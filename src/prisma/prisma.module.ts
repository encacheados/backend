import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { TENANT_PRISMA, createTenantPrisma } from './tenant-prisma';

@Module({
  providers: [
    PrismaService,
    { provide: TENANT_PRISMA, useFactory: createTenantPrisma, inject: [PrismaService] },
  ],
  exports: [PrismaService, TENANT_PRISMA],
})
export class PrismaModule {}
