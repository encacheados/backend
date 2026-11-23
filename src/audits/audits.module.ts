import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditCreationService } from './audit-creation.service';
import { AuditTeamsController } from './audit-teams.controller';
import { AuditsAdminController } from './audits-admin.controller';
import { AuditsController } from './audits.controller';
import { AuditsService } from './audits.service';

@Module({
  imports: [PrismaModule],
  controllers: [AuditsController, AuditsAdminController, AuditTeamsController],
  providers: [AuditsService, AuditCreationService],
})
export class AuditsModule {}
