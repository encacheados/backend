import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { trim } from '../../../common/dto/trim';

export const MAX_MODULE_NAME_LENGTH = 200;

export class ModuleNameDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_MODULE_NAME_LENGTH)
  name!: string;
}
