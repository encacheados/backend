import { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { CurrentUser } from './current-user.decorator';

type ParamFactory = (data: unknown, context: ExecutionContext) => unknown;

function factoryOf(decorator: () => ParameterDecorator): ParamFactory {
  class Controller {
    handler(@decorator() _user: unknown): void {}
  }
  const metadata = Reflect.getMetadata(ROUTE_ARGS_METADATA, Controller, 'handler');
  return Object.values<{ factory: ParamFactory }>(metadata)[0].factory;
}

describe('@CurrentUser', () => {
  it('entrega el usuario que el guard dejó en la request', () => {
    const user = { id: '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70', name: 'Ana' };
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;

    expect(factoryOf(CurrentUser)(undefined, context)).toBe(user);
  });
});
