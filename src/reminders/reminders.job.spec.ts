import { Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { RemindersService } from './reminders.service';
import { REMINDERS_JOB_NAME, RemindersJob } from './reminders.job';

describe('RemindersJob', () => {
  const originalEnv = process.env;
  const reminders = { runOnce: jest.fn() };
  let registry: SchedulerRegistry;
  let job: RemindersJob;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    process.env = { ...originalEnv };
    registry = new SchedulerRegistry();
    job = new RemindersJob(reminders as unknown as RemindersService, registry);
  });

  afterEach(() => {
    if (registry.doesExist('cron', REMINDERS_JOB_NAME)) {
      registry.deleteCronJob(REMINDERS_JOB_NAME);
    }
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('no programa nada si REMINDERS_ENABLED no es true', () => {
    process.env.REMINDERS_ENABLED = 'false';

    job.onApplicationBootstrap();

    expect(registry.doesExist('cron', REMINDERS_JOB_NAME)).toBe(false);
  });

  it('programa el cron con la expresión y la zona horaria del entorno', () => {
    process.env.REMINDERS_ENABLED = 'true';
    process.env.REMINDERS_CRON = '30 8 * * 1-5';
    process.env.REMINDERS_TIMEZONE = 'America/Santiago';

    job.onApplicationBootstrap();

    const cron = registry.getCronJob(REMINDERS_JOB_NAME);
    expect(cron.cronTime.source).toBe('30 8 * * 1-5');
    expect(cron.cronTime.timeZone).toBe('America/Santiago');
    expect(cron.isActive).toBe(true);
  });

  it('usa 9:00 en America/Santiago por defecto', () => {
    process.env.REMINDERS_ENABLED = 'true';
    delete process.env.REMINDERS_CRON;
    delete process.env.REMINDERS_TIMEZONE;

    job.onApplicationBootstrap();

    const cron = registry.getCronJob(REMINDERS_JOB_NAME);
    expect(cron.cronTime.source).toBe('0 9 * * *');
    expect(cron.cronTime.timeZone).toBe('America/Santiago');
  });

  it('falla al iniciar si la expresión cron es inválida', () => {
    process.env.REMINDERS_ENABLED = 'true';
    process.env.REMINDERS_CRON = 'todos los días';

    expect(() => job.onApplicationBootstrap()).toThrow();
  });

  it('run registra el error sin propagarlo', async () => {
    reminders.runOnce.mockRejectedValue(new Error('base caída'));

    await expect(job.run()).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalled();
  });

  it('run no se superpone con una corrida en curso', async () => {
    let finish!: () => void;
    reminders.runOnce.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    const first = job.run();
    await job.run();
    finish();
    await first;

    expect(reminders.runOnce).toHaveBeenCalledTimes(1);
  });
});
