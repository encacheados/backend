import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { RequestLoggerMiddleware } from './request-logger.middleware';

// Módulo autocontenido: para quitarlo basta con sacarlo de los imports de AppModule.
// Se prende con REQUEST_LOGGING=true; apagado no registra el middleware.
@Module({})
export class RequestLoggerModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    if (process.env.REQUEST_LOGGING !== 'true') return;
    consumer.apply(RequestLoggerMiddleware).forRoutes('*path');
  }
}
