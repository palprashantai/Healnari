import dns from 'node:dns';

// Force Node.js to resolve IPv4 addresses first.
// On cloud environments like Render, outbound IPv6 routing is unsupported or disabled,
// which causes connections to dual-stack services (such as Gmail SMTP 2607:f8b0:...:587)
// to fail with `connect ENETUNREACH` or hang and trigger connection timeouts.
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ValidationPipe, BadRequestException } from '@nestjs/common';
import { AllExceptionsFilter } from './core/filters/http-exception.filter';
import { ERROR_CODES } from './core/constants/errors.constant';
import { initSentry } from './core/monitoring/sentry';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import compression from 'compression';

initSentry();

const DEFAULT_ALLOWED_ORIGINS = [
  'https://healnari.vercel.app',
  'https://healnari-api.onrender.com',
  'https://healnari.onrender.com',
  ...(process.env.NODE_ENV === 'production'
    ? []
    : [
        'http://localhost:5173',
        'http://localhost:3000',
        'http://localhost:3001',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:3001',
        'http://127.0.0.1:5173',
      ]),
];

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Increase payload limit to handle document uploads (base64 Data URLs)
  // Preserve rawBody bytes so webhook HMAC signature checks hash exact wire bytes.
  app.use(
    json({
      limit: '25mb',
      verify: (req: any, _res, buf) => {
        if (req?.originalUrl?.includes('/webhook/')) {
          req.rawBody = buf;
        }
      },
    }),
  );
  app.use(urlencoded({ limit: '25mb', extended: true }));

  // Use Helmet for security headers
  app.use(helmet());

  // Gzip/brotli-negotiated compression for JSON responses — analytics and
  // list endpoints ship uncompressed multi-KB payloads otherwise.
  app.use(compression());

  // Allow the frontend dev/prod origin(s) to make requests.
  // FRONTEND_URL may hold a single origin or a comma-separated list; it is
  // merged with the known defaults so a misconfigured/missing env var on the
  // host (e.g. Render) never silently locks out the deployed frontend.
  const envOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set([...envOrigins, ...DEFAULT_ALLOWED_ORIGINS]),
  );

  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  // Apply Global Validation Pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (validationErrors = []) => {
        const details: Record<string, string> = {};
        const extract = (errs: any[]) => {
          for (const err of errs) {
            if (err.constraints) {
              details[err.property] = Object.values(
                err.constraints,
              )[0] as string;
            }
            if (err.children && err.children.length > 0) {
              extract(err.children);
            }
          }
        };
        extract(validationErrors);
        return new BadRequestException({
          message: 'Validation failed',
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          details,
        });
      },
    }),
  );

  // Apply Global Exception Filter (Error Handling)
  app.useGlobalFilters(new AllExceptionsFilter());

  // Swagger API docs — dev-only (AUDIT_REPORT.md SEC-2). Publicly exposing
  // the exact shape of every endpoint/DTO in production materially eases
  // enumeration/IDOR attempts against a healthcare API.
  const swaggerEnabled = process.env.NODE_ENV !== 'production';
  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('HealNari API')
      .setDescription('The modular backend REST API for the HealNari platform.')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT || 5000;
  await app.listen(port);

  const url = await app.getUrl();
  if (swaggerEnabled) console.log(`Swagger docs available at ${url}/api/docs`);
}
void bootstrap();
