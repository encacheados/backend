import { IsISO8601, Matches } from 'class-validator';
import { ISO_TIMEZONE_MESSAGE, ISO_TIMEZONE_SUFFIX } from '../../common/dto/iso-date';

export class DeadlinesQueryDto {
  @IsISO8601({ strict: true })
  @Matches(ISO_TIMEZONE_SUFFIX, { message: ISO_TIMEZONE_MESSAGE })
  from!: string;

  @IsISO8601({ strict: true })
  @Matches(ISO_TIMEZONE_SUFFIX, { message: ISO_TIMEZONE_MESSAGE })
  to!: string;
}
