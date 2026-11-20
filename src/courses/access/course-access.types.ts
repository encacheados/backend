import { VersionStatus } from '../../generated/prisma/client';
import { CourseVersionData } from './course-access.service';

export interface ReadableCourse {
  course: {
    id: string;
    title: string;
    description: string | null;
    updatedAt: Date;
    status: VersionStatus;
    instructor: { id: string; name: string } | null;
  };
  version: CourseVersionData;
  isEditor: boolean;
}
