import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { DeadlineList, SummaryResponse } from './dashboard.response';
import { DashboardService } from './dashboard.service';
import { DeadlinesQueryDto } from './dto/deadlines-query.dto';
import { TeamComplianceResponse } from '../teams/team.response';
import { TeamsService } from '../teams/teams.service';


@ApiTags('dashboard')
@ApiWorkspace()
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

  @Get('deadlines')
  getDeadlines(@Query() query: DeadlinesQueryDto): Promise<DeadlineList> {
    return this.dashboardService.getDeadlines(query);
  }
}
