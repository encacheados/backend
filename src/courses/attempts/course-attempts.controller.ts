import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/current-user.decorator';
import { mergeCauses } from '../../common/swagger/api-errors.decorator';
import { ApiWorkspace, ApiWorkspaceErrors } from '../../common/swagger/api-workspace.decorator';
import { CurrentRole } from '../../common/tenant/current-role.decorator';
import { UserRole } from '../../generated/prisma/client';
import {
  ALREADY_PASSED,
  ATTEMPTS_EXHAUSTED,
  COURSE_READ_ERRORS,
  INCOMPLETE_ANSWERS,
  MODULES_INCOMPLETE,
  PAST_DUE,
} from '../access/course-api-errors';
import { AttemptResponse } from './course-attempt.response';
import { CourseAttemptsService } from './course-attempts.service';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';

@ApiTags('evaluation')
@ApiWorkspace()
@Controller('courses/:courseId/evaluation/attempts')
export class CourseAttemptsController {
  constructor(private readonly attemptsService: CourseAttemptsService) {}

  @ApiWorkspaceErrors(
    mergeCauses(COURSE_READ_ERRORS, {
      400: [
        INCOMPLETE_ANSWERS,
        'Una alternativa no es de la pregunta indicada',
        'Algún campo no cumple sus reglas',
      ],
      409: [ALREADY_PASSED, PAST_DUE, ATTEMPTS_EXHAUSTED, MODULES_INCOMPLETE],
    }),
  )
  @Post()
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentRole() role: UserRole,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: SubmitAttemptDto,
  ): Promise<AttemptResponse> {
    return this.attemptsService.submit(user.id, role, courseId, dto);
  }
}
