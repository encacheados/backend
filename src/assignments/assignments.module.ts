import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AssignableTeamsService } from './assignable-teams.service';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { MemberAssignmentsService } from './member-assignments.service';

@Module({
  imports: [PrismaModule],
  controllers: [AssignmentsController],
  providers: [AssignmentsService, AssignableTeamsService, MemberAssignmentsService],
  exports: [MemberAssignmentsService],
})
export class AssignmentsModule {}
