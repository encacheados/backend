import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AuditCreationService } from './audit-creation.service';
import { AuditTeamsResponse } from './audit.response';
import { AUDIT_TEAMS_ERRORS } from './audits-api-errors';

@ApiTags('audits')
@ApiWorkspace()
@Controller('courses/:courseId/audit-teams')
export class AuditTeamsController {
  constructor(private readonly auditCreation: AuditCreationService) {}

  @ApiWorkspaceErrors(AUDIT_TEAMS_ERRORS)
  @Get()
  @UseGuards(WorkspaceAdminGuard)
  list(@Param('courseId', ParseUUIDPipe) courseId: string): Promise<AuditTeamsResponse> {
    return this.auditCreation.listEligibleTeams(courseId);
  }
}
