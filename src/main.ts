import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { PinoLoggerService } from './common/logging/pino-logger.service';
import { assertBusinessTimezone } from './config/timezone';
import { configureApp } from './app.setup';

/**
 * La documentación solo se publica en desarrollo/pruebas o con
 * ENABLE_SWAGGER=true; staging y producción no la exponen por omisión.
 */
function swaggerEnabled(nodeEnv: string, flag: string | undefined): boolean {
  const normalized = flag?.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return nodeEnv === 'development' || nodeEnv === 'test';
}

async function bootstrap() {
  assertBusinessTimezone();
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });
  const config = app.get(ConfigService);
  const pinoLogger = app.get(PinoLoggerService);

  const port = config.get<number>('PORT', 3920);
  const nodeEnv = config.get<string>('NODE_ENV', 'development');

  app.useLogger(pinoLogger);
  configureApp(app);

  if (swaggerEnabled(nodeEnv, config.get<string>('ENABLE_SWAGGER'))) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Leonice Spa API')
      .setDescription('API del backend de Leonice Spa')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();

  await app.listen(port, '0.0.0.0');
}

bootstrap().catch((err) => {
  console.error('Error fatal al iniciar la aplicación', err);
  process.exit(1);
});
