import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ADMIN_REQUIRED } from '../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { DeadlineList, SummaryResponse } from './dashboard.response';
import { DashboardService } from './dashboard.service';
import { DeadlinesQueryDto } from './dto/deadlines-query.dto';
import { TeamComplianceResponse } from '../teams/team.response';
import { TeamsService } from '../teams/teams.service';


@ApiTags('dashboard')
@ApiWorkspace({ 403: [ADMIN_REQUIRED] })
@UseGuards(WorkspaceAdminGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly teamsService: TeamsService,
  ) {}

  @Get('summary')
  getSummary(): Promise<SummaryResponse> {
    return this.dashboardService.getSummary();
  }

  @Get('team-compliance')
  getTeamCompliance(): Promise<TeamComplianceResponse[]> {
    return this.teamsService.getCompliance();
  }

  @ApiWorkspaceErrors({
    400: ['from o to faltan o no son ISO 8601 con zona horaria', 'from no es anterior a to'],
    403: [ADMIN_REQUIRED],
  })
  @Get('deadlines')
  getDeadlines(@Query() query: DeadlinesQueryDto): Promise<DeadlineList> {
    return this.dashboardService.getDeadlines(query);
  }
}
