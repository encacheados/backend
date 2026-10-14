import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { UserResponse } from '../users/users.service';
import { AddMemberDto } from './dto/add-member.dto';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesService } from './workspaces.service';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post(':workspaceId/members')
  @UseGuards(WorkspaceAdminGuard)
  addMember(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddMemberDto,
  ): Promise<UserResponse> {
    return this.workspacesService.addMember(workspaceId, user.id, dto);
  }
}
