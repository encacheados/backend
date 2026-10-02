import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { RequestLoggerModule } from './request-logger/request-logger.module';

@Module({
  imports: [RequestLoggerModule],
  controllers: [AppController],
})
export class AppModule {}
