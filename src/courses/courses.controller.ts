import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseResponse, CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';

@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Post()
  @UseGuards(WorkspaceAdminGuard)
  create(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCourseDto,
  ): Promise<CourseResponse> {
    return this.coursesService.create(workspaceId, user.id, dto);
  }
}
