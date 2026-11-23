import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { AuditCreationService } from './audit-creation.service';
import { CreatedAudit } from './audit.response';
import { CREATE_AUDIT_ERRORS } from './audits-api-errors';
import { CreateAuditDto } from './dto/create-audit.dto';

@ApiTags('audits')
@ApiWorkspace()
@Controller('audits')
export class AuditsAdminController {
  constructor(private readonly auditCreation: AuditCreationService) {}

  @ApiWorkspaceErrors(CREATE_AUDIT_ERRORS)
  @Post()
  @UseGuards(WorkspaceAdminGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAuditDto,
  ): Promise<CreatedAudit> {
    return this.auditCreation.create(workspaceId, user.id, dto);
  }
}
