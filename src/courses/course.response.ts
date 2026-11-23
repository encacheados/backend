import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserStatus, VersionStatus } from '../generated/prisma/client';

export class CourseResponse {
  id!: string;
  title!: string;
}

export class MyCourse {
  id!: string;
  title!: string;

  @ApiProperty({ enum: VersionStatus })
  status!: VersionStatus;
}

export class MyCourseList {
  courses!: MyCourse[];
}

export class CourseInstructor {
  id!: string;
  name!: string;
}

export class CourseSummaryInstructor extends CourseInstructor {
  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;
}

export class CourseInstructorResponse {
  courseId!: string;
  instructor!: CourseInstructor;
}

export class CourseSummary {
  id!: string;
  title!: string;

  @ApiProperty({ enum: VersionStatus })
  status!: VersionStatus;

  instructor!: CourseSummaryInstructor | null;
}

export class CourseList {
  courses!: CourseSummary[];

  @ApiProperty({ type: 'integer' })
  total!: number;
}

export class CourseReadiness {
  ready!: boolean;
  missing!: string[];
}

export class CourseDetail {
  id!: string;
  name!: string;
  description!: string | null;
  updatedAt!: Date;

  @ApiProperty({ enum: VersionStatus })
  status!: VersionStatus;

  instructor!: CourseInstructor | null;

  @ApiPropertyOptional({ description: 'Solo para quien puede editar el curso' })
  readiness?: CourseReadiness | null;
}

export class CourseEvaluation {
  courseId!: string;

  @ApiProperty({ type: 'integer', nullable: true })
  maxAttempts!: number | null;

  passingScore!: number;
}

export class PublishResponse {
  id!: string;

  @ApiProperty({ enum: VersionStatus })
  status!: VersionStatus;

  publishedAt!: Date;
}
