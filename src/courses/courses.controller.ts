import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { CurrentWorkspace } from '../common/tenant/current-workspace.decorator';
import { WorkspaceAdminGuard } from '../workspaces/workspace-admin.guard';
import { CourseInstructorResponse, CourseList, CourseResponse, CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { AddInstructorDto } from './dto/add-instructor.dto';
import { ListCoursesQueryDto } from './dto/list-courses-query.dto';

@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  @UseGuards(WorkspaceAdminGuard)
  list(@Query() query: ListCoursesQueryDto): Promise<CourseList> {
    return this.coursesService.list(query);
  }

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
