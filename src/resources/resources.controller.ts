import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { CourseEditorGuard } from '../courses/course-editor.guard';
import { CreateResourceDto } from './dto/create-resource.dto';
import { FileResponse, UploadRequestResponse } from './resource.response';
import { ResourcesService } from './resources.service';

@ApiTags('resources')
@ApiWorkspace()
@UseGuards(CourseEditorGuard)
@Controller('courses/:courseId/modules/:moduleId/file')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Post()
  requestUpload(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: CreateResourceDto,
  ): Promise<UploadRequestResponse> {
    return this.resourcesService.requestUpload(workspaceId, user.id, courseId, moduleId, dto);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  confirmUpload(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ): Promise<FileResponse> {
    return this.resourcesService.confirmUpload(workspaceId, user.id, courseId, moduleId);
  }
}
