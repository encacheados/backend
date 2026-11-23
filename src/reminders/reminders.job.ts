import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { DEFAULT_REMINDERS_TIMEZONE } from './reminder-templates';
import { RemindersService } from './reminders.service';

export const REMINDERS_JOB_NAME = 'reminders';
export const DEFAULT_REMINDERS_CRON = '0 9 * * *';

@Injectable()
export class RemindersJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(RemindersJob.name);
  private running = false;

  constructor(
    private readonly reminders: RemindersService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onApplicationBootstrap(): void {
    const enabled = process.env.REMINDERS_ENABLED === 'true';
    if (!enabled) return;
    this.schedule(
      process.env.REMINDERS_CRON || DEFAULT_REMINDERS_CRON,
      process.env.REMINDERS_TIMEZONE || DEFAULT_REMINDERS_TIMEZONE,
    );
  }

  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.reminders.runOnce();
    } catch (error) {
      this.logger.error(`Falló la corrida de recordatorios: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private schedule(cronTime: string, timeZone: string): void {
    const job = CronJob.from({ cronTime, timeZone, onTick: () => this.run() });
    this.schedulerRegistry.addCronJob(REMINDERS_JOB_NAME, job);
    job.start();
    this.logger.log(`Recordatorios programados: "${cronTime}" (${timeZone})`);
  }
}
