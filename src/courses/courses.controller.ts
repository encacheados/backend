import { Body, Controller, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseInstructorResponse, CourseResponse, CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { AddInstructorDto } from './dto/add-instructor.dto';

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

  @Post(':courseId/instructor')
  @UseGuards(WorkspaceAdminGuard)
  addInstructor(
    @CurrentWorkspace() workspaceId: string,
    @CurrentUser() author: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: AddInstructorDto,
  ): Promise<CourseInstructorResponse> {
    return this.coursesService.addInstructor(author.id, workspaceId, courseId, dto.instructorRut);
  }
}
