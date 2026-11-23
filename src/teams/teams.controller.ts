import { Body, Controller, Get, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ADMIN_REQUIRED } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AssignMembersDto } from './dto/assign-members.dto';
import { CreateTeamDto } from './dto/create-team.dto';
import { ListTeamsQueryDto } from './dto/list-teams-query.dto';
import { RemoveMembersDto } from './dto/remove-members.dto';
import { TeamCreationResponse, TeamList } from './team.response';
import { TeamsService } from './teams.service';

const INVALID_MEMBERS =
  'membersIds no es un arreglo de UUID de colaboradores activos del workspace';

@ApiTags('teams')
@ApiWorkspace({ 403: [ADMIN_REQUIRED] })
@UseGuards(WorkspaceAdminGuard)
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @ApiWorkspaceErrors({
    400: ['status o hasAssignments no son válidos'],
    403: [ADMIN_REQUIRED],
  })
  @Get()
  list(@Query() query: ListTeamsQueryDto): Promise<TeamList> {
    return this.teamsService.listTeams(query);
  }

  @ApiWorkspaceErrors({
    400: ['name falta o está vacío', INVALID_MEMBERS],
    403: [ADMIN_REQUIRED],
    409: ['Otro equipo del workspace tiene el mismo nombre'],
  })
  @Post()
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTeamDto,
  ): Promise<TeamCreationResponse> {
    return this.teamsService.createTeam(workspaceId, user.id, dto.name, dto.membersIds);
  }

  @ApiWorkspaceErrors({
    400: ['teamId falta o no es un UUID', INVALID_MEMBERS],
    403: [ADMIN_REQUIRED],
    404: ['El equipo no existe en este workspace'],
    409: ['Otra solicitud agregó a uno de los miembros al mismo tiempo; basta con reintentar'],
  })
  @Patch('assign-members')
  assignMembers(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignMembersDto,
  ): Promise<void> {
    return this.teamsService.assignMembers(workspaceId, user.id, dto.teamId, dto.membersIds);
  }

  @ApiWorkspaceErrors({
    400: [
      'teamId falta o no es un UUID',
      'membersIds falta, está vacío o tiene elementos que no son UUID',
    ],
    403: [ADMIN_REQUIRED],
    404: ['El equipo no existe en este workspace'],
  })
  @Patch('remove-members')
  removeMembers(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RemoveMembersDto,
  ): Promise<void> {
    return this.teamsService.removeMembers(workspaceId, user.id, dto);
  }
}
