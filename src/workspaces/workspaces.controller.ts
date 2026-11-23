import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ADMIN_REQUIRED } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { UserResponse } from '../users/user.response';
import { AddMemberDto } from './dto/add-member.dto';
import { ListMembersQueryDto } from './dto/list-members-query.dto';
import { LookupMemberQueryDto } from './dto/lookup-member-query.dto';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspaceContext, WorkspaceMemberList } from './workspace.response';
import { WorkspacesService } from './workspaces.service';

@ApiTags('workspaces')
@ApiWorkspace()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @ApiWorkspaceErrors({
    400: ['rut falta o no es válido', 'role no es collaborator, instructor ni auditor'],
    403: [ADMIN_REQUIRED],
    404: ['Ninguna cuenta tiene ese RUT'],
    409: ['La persona ya es miembro activo del workspace'],
  })
  @Post('members')
  @UseGuards(WorkspaceAdminGuard)
  addMember(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddMemberDto,
  ): Promise<UserResponse> {
    return this.workspacesService.addMember(workspaceId, user.id, dto);
  }

  @ApiWorkspaceErrors({
    400: ['role, status, hasAssignments, skip o take no son válidos'],
    403: [ADMIN_REQUIRED],
  })
  @Get('members')
  @UseGuards(WorkspaceAdminGuard)
  listMembers(@Query() query: ListMembersQueryDto): Promise<WorkspaceMemberList> {
    return this.workspacesService.listMembers(query);
  }

  @ApiWorkspaceErrors({
    400: ['rut falta, no está en formato canónico o no es válido'],
    403: [ADMIN_REQUIRED],
    404: ['Ninguna cuenta tiene ese RUT'],
  })
  @Get('members/lookup')
  @UseGuards(WorkspaceAdminGuard)
  lookupMember(@Query() { rut }: LookupMemberQueryDto): Promise<UserResponse> {
    return this.workspacesService.lookupUserByRut(rut);
  }

  @ApiWorkspaceErrors({
    400: ['userId no es un UUID', 'No puedes desactivar tu propia membresía'],
    403: [ADMIN_REQUIRED],
    404: ['La persona no es miembro del workspace'],
  })
  @Delete('members/:userId')
  @UseGuards(WorkspaceAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  deactivateMember(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    return this.workspacesService.deactivateMember(workspaceId, user.id, userId);
  }

  @Get('context')
  getContext(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WorkspaceContext> {
    return this.workspacesService.getContext(user, workspaceId);
  }
}
