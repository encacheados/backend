import { Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { SkipTenant } from '../common/tenant/skip-tenant.decorator';
import { TokenGuard } from '../common/token/token.guard';
import { ReminderRunResult } from './reminder.types';
import { RemindersService } from './reminders.service';

export const REMINDERS_TOKEN_HEADER = 'x-reminders-token';

@ApiExcludeController()
@Public()
@SkipTenant()
@UseGuards(TokenGuard('REMINDERS_TOKEN', REMINDERS_TOKEN_HEADER))
@Controller('internal/reminders')
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Post('run')
  @HttpCode(HttpStatus.OK)
  run(): Promise<ReminderRunResult> {
    return this.reminders.runOnce();
  }
}
