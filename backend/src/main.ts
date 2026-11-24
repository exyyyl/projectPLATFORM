import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { AppModule } from './app.module';
import { resolveCorsOrigins } from './common/config/cors.config';
import { API_PREFIX } from './common/constants';
import { ApiExceptionFilter } from './common/http/api-exception.filter';
import { requestObservability } from './common/http/request-observability.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 0));
  app.enableShutdownHooks();

  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
      { path: 'docs', method: RequestMethod.ALL },
      { path: 'docs-json', method: RequestMethod.ALL },
    ],
  });

  app.use(helmet());
  app.use(cookieParser());
  app.use(requestObservability);
  app.useGlobalFilters(new ApiExceptionFilter(app.get(HttpAdapterHost)));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors({
    origin: resolveCorsOrigins(process.env),
    credentials: true,
    exposedHeaders: [
      'X-Request-Id',
      'Retry-After',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
    ],
  });

  const swaggerEnabled =
    process.env.SWAGGER_ENABLED === 'true' ||
    (process.env.NODE_ENV !== 'production' &&
      process.env.SWAGGER_ENABLED !== 'false');
  if (swaggerEnabled) {
    if (process.env.NODE_ENV === 'production') {
      app.use(['/docs', '/docs-json'], swaggerBasicAuth);
    }
    const swaggerConfig = new DocumentBuilder()
      .setTitle('projectPLATFORM API')
      .setDescription(
        'Canonical narrative contracts are in backend/API_REFERENCE.md',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addCookieAuth('refreshToken')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      jsonDocumentUrl: 'docs-json',
      raw: ['json'],
    });
  }

  await app.listen(process.env.PORT ?? 3000);
}

function swaggerBasicAuth(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const authorization = request.header('authorization') ?? '';
  const encoded = authorization.startsWith('Basic ')
    ? authorization.slice(6)
    : '';
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  const username = separator >= 0 ? decoded.slice(0, separator) : '';
  const password = separator >= 0 ? decoded.slice(separator + 1) : '';
  if (
    !safeEqual(username, process.env.SWAGGER_USERNAME ?? '') ||
    !safeEqual(password, process.env.SWAGGER_PASSWORD ?? '')
  ) {
    response.setHeader('WWW-Authenticate', 'Basic realm="API documentation"');
    response.status(401).json({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Swagger authentication is required',
      timestamp: new Date().toISOString(),
      path: request.originalUrl,
      requestId: request.requestId,
    });
    return;
  }
  next();
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}
void bootstrap();
