import { Body, Controller, Param, Post, UseGuards, Get } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { UserResponse } from '../users/users.service';
import { AddMemberDto } from './dto/add-member.dto';
import { WorkspaceAdminGuard } from './workspace-admin.guard';
import { WorkspacesService, WorkspaceContext } from './workspaces.service';
import { CreateCourseDto } from '../courses/dto/create-course.dto';
import { CourseResponse, CoursesService } from '../courses/courses.service';

@Controller('workspaces')
export class WorkspacesController {
  constructor(
    private readonly workspacesService: WorkspacesService,
    private readonly coursesService: CoursesService
  ) {}

  @Post(':workspaceId/members')
  @UseGuards(WorkspaceAdminGuard)
  addMember(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddMemberDto,
  ): Promise<UserResponse> {
    return this.workspacesService.addMember(workspaceId, user.id, dto);
  }

  @Post(':workspaceId/courses')
  @UseGuards(WorkspaceAdminGuard)
  createCourse(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCourseDto
  ): Promise<CourseResponse> {
    return this.coursesService.create(workspaceId, user.id, dto)
  }


  @Get(':workspaceId/context')
  getContext(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AuthenticatedUser
  ) : Promise<WorkspaceContext> {
    return this.workspacesService.getContext(user, workspaceId)
  }
}
