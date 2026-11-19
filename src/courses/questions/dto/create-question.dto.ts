import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';
import { trim } from '../../../common/dto/trim';
import { MAX_OPTIONS, MIN_OPTIONS } from '../../access/course-readiness';

function ExactlyOneCorrect(validationOptions?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'exactlyOneCorrect',
      target: target.constructor,
      propertyName: propertyName as string,
      options: {
        message: '$property debe tener exactamente una opción correcta',
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) =>
          Array.isArray(value) &&
          value.filter((option: { isCorrect?: unknown }) => option?.isCorrect === true).length === 1,
      },
    });
  };
}

export class CreateQuestionOptionDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  content!: string;

  @IsBoolean()
  isCorrect!: boolean;
}

export class CreateQuestionDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  prompt!: string;

  @IsArray()
  @ArrayMinSize(MIN_OPTIONS)
  @ArrayMaxSize(MAX_OPTIONS)
  @ValidateNested({ each: true })
  @Type(() => CreateQuestionOptionDto)
  @ExactlyOneCorrect()
  options!: CreateQuestionOptionDto[];
}
