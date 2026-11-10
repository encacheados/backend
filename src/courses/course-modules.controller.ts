import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ApiWorkspace } from '../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../common/tenant/current-role.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { UserRole } from '../generated/prisma/client';
import { CourseEditorGuard } from './course-editor.guard';
import { ModuleResponse } from './course-module.response';
import { CourseModulesService } from './course-modules.service';
import { ModuleNameDto } from './dto/module-name.dto';

@ApiTags('modules')
@ApiWorkspace()
@Controller('courses/:courseId/modules')
export class CourseModulesController {
  constructor(private readonly modulesService: CourseModulesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<ModuleResponse[]> {
    return this.modulesService.list(courseId, user.id, role);
  }

  @Post()
  @UseGuards(CourseEditorGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: ModuleNameDto,
  ): Promise<ModuleResponse> {
    return this.modulesService.create(workspaceId, user.id, courseId, dto);
  }

  @Patch(':moduleId')
  @UseGuards(CourseEditorGuard)
  rename(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: ModuleNameDto,
  ): Promise<ModuleResponse> {
    return this.modulesService.rename(workspaceId, user.id, courseId, moduleId, dto);
  }

  @Delete(':moduleId')
  @UseGuards(CourseEditorGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
  ): Promise<void> {
    return this.modulesService.remove(workspaceId, user.id, courseId, moduleId);
  }
}
