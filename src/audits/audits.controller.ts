import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { AuditDetail, AuditList } from './audit.response';
import { GET_AUDIT_ERRORS, LIST_AUDITS_ERRORS } from './audits-api-errors';
import { AuditsService } from './audits.service';
import { WorkspaceAuditorGuard } from './workspace-auditor.guard';

@ApiTags('audits')
@ApiWorkspace()
@Controller('me/audits')
@UseGuards(WorkspaceAuditorGuard)
export class AuditsController {
  constructor(private readonly auditsService: AuditsService) {}

  @ApiWorkspaceErrors(LIST_AUDITS_ERRORS)
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ): Promise<AuditList> {
    return this.auditsService.listForAuditor(user.id, query);
  }

  @ApiWorkspaceErrors(GET_AUDIT_ERRORS)
  @Get(':auditId')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('auditId', ParseUUIDPipe) auditId: string,
  ): Promise<AuditDetail> {
    return this.auditsService.findForAuditor(user.id, auditId);
  }
}
