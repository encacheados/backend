import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LoginDto } from './login.dto';

describe('LoginDto', () => {
  const toDto = (plain: object) => plainToInstance(LoginDto, plain);

  it('normaliza el email a minúsculas y sin espacios', () => {
    expect(toDto({ email: ' Ana@Mail.CL ', password: 'x' }).email).toBe('ana@mail.cl');
  });

  it('reporta errores si el email no es válido o falta la contraseña', async () => {
    const errors = await validate(toDto({ email: 123, password: '' }));

    expect(errors.map(({ property }) => property)).toEqual(['email', 'password']);
  });
});
