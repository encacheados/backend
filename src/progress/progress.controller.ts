import { Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { ModuleCompletionResponse } from './module-completion.response';
import { COMPLETE_MODULE_ERRORS, OPEN_MODULE_ERRORS } from './progress-api-errors';
import { ProgressService } from './progress.service';

@ApiTags('progress')
@ApiWorkspace()
@Controller('me/courses/:courseId/modules/:moduleId')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  @ApiWorkspaceErrors(OPEN_MODULE_ERRORS)
  @Post('open')
  @HttpCode(HttpStatus.NO_CONTENT)
  open(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ): Promise<void> {
    return this.progressService.openModule(user.id, courseId, moduleId);
  }

  @ApiWorkspaceErrors(COMPLETE_MODULE_ERRORS)
  @Post('complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ): Promise<ModuleCompletionResponse> {
    return this.progressService.completeModule(user.id, courseId, moduleId);
  }
}
