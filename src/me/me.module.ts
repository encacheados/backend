import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { MeController } from './me.controller';

@Module({
  imports: [WorkspacesModule, AssignmentsModule],
  controllers: [MeController],
})
export class MeModule {}
