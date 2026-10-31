import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { TeamsModule } from '../teams/teams.module';

@Module({
  imports: [PrismaModule, TeamsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
