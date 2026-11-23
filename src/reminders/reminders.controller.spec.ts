import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

describe('RemindersController', () => {
  it('run dispara una corrida y devuelve sus contadores', async () => {
    const result = { sent: 2, skipped: 1, failed: 0 };
    const reminders = { runOnce: jest.fn().mockResolvedValue(result) };
    const controller = new RemindersController(reminders as unknown as RemindersService);

    await expect(controller.run()).resolves.toEqual(result);
    expect(reminders.runOnce).toHaveBeenCalledTimes(1);
  });
});
