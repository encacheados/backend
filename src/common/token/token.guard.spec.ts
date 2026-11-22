import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { TokenGuard } from './token.guard';

describe('TokenGuard', () => {
  const Guard = TokenGuard('TEST_TOKEN', 'x-test-token');
  const guard = new Guard();

  function contextWith(headers: Record<string, unknown>): ExecutionContext {
    return {
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    process.env.TEST_TOKEN = 'token-correcto';
  });

  afterEach(() => {
    delete process.env.TEST_TOKEN;
  });

  it('deja pasar con el token correcto en el header configurado', () => {
    expect(guard.canActivate(contextWith({ 'x-test-token': 'token-correcto' }))).toBe(true);
  });

  it('ignora el token si viene en otro header', () => {
    expect(() => guard.canActivate(contextWith({ 'x-health-token': 'token-correcto' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('rechaza un token incorrecto', () => {
    expect(() => guard.canActivate(contextWith({ 'x-test-token': 'otro' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('rechaza todo si la variable no está configurada', () => {
    delete process.env.TEST_TOKEN;
    expect(() => guard.canActivate(contextWith({ 'x-test-token': '' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('cada guard lee su propia variable', () => {
    const Other = TokenGuard('OTHER_TOKEN', 'x-test-token');
    expect(() =>
      new Other().canActivate(contextWith({ 'x-test-token': 'token-correcto' })),
    ).toThrow(UnauthorizedException);
  });
});
