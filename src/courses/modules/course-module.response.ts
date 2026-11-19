import { ApiProperty } from '@nestjs/swagger';
import { FileResponse } from '../../resources/resource.response';

export class ModuleResponse {
  id!: string;
  courseId!: string;
  name!: string;

  @ApiProperty({ type: 'integer' })
  position!: number;

  file!: FileResponse | null;
}
