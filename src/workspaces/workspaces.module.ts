import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '../users/users.module';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';

@Module({
  imports: [PrismaModule, UsersModule],
  controllers: [WorkspacesController],
  providers: [WorkspacesService, WorkspaceAdminGuard],
  exports: [WorkspacesService, WorkspaceAdminGuard],
})
export class WorkspacesModule {}
