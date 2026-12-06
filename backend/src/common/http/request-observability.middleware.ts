import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

const logger = new Logger('HTTP');

export function requestObservability(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const incoming = request.header('x-request-id');
  request.requestId =
    incoming && /^[a-zA-Z0-9._-]{1,100}$/.test(incoming)
      ? incoming
      : randomUUID();
  response.setHeader('x-request-id', request.requestId);
  const startedAt = process.hrtime.bigint();

  response.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const user = requestUser(request);
    logger.log(
      JSON.stringify({
        event: 'http_request',
        requestId: request.requestId,
        method: request.method,
        path: request.path,
        statusCode: response.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        userId: user?.id,
        tenantId: user?.tenantId,
        role: user?.role,
      }),
    );
  });
  next();
}

function requestUser(request: Request) {
  const candidate: unknown = (request as unknown as { user?: unknown }).user;
  if (!candidate || typeof candidate !== 'object') return undefined;
  const value = candidate as Record<string, unknown>;
  return {
    id: typeof value.id === 'number' ? value.id : undefined,
    tenantId: typeof value.tenantId === 'number' ? value.tenantId : undefined,
    role: typeof value.role === 'string' ? value.role : undefined,
  };
}
