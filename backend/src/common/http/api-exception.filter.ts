import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { Request } from 'express';

interface ExceptionBody {
  statusCode?: number;
  error?: string;
  message?: string | string[];
}

@Catch()
export class ApiExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {
    super(adapterHost.httpAdapter);
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<unknown>();
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionBody = this.exceptionBody(exception);
    const messages = Array.isArray(exceptionBody.message)
      ? exceptionBody.message
      : exceptionBody.message
        ? [exceptionBody.message]
        : [];
    const publicMessages =
      statusCode >= 500 ? ['Internal server error'] : messages;
    const fallback = HttpStatus[statusCode] || 'Request failed';
    const body = {
      statusCode,
      code: this.code(exceptionBody.error || fallback),
      message: publicMessages[0] || fallback,
      ...(publicMessages.length > 1 ? { details: publicMessages } : {}),
      timestamp: new Date().toISOString(),
      path: request.originalUrl,
      requestId: request.requestId,
    };

    if (statusCode >= 500) {
      const error =
        exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(
        JSON.stringify({
          event: 'unhandled_http_exception',
          requestId: request.requestId,
          method: request.method,
          path: request.path,
          statusCode,
          error,
        }),
      );
    }

    this.adapterHost.httpAdapter.reply(response, body, statusCode);
  }

  private exceptionBody(exception: unknown): ExceptionBody {
    if (!(exception instanceof HttpException)) return {};
    const response = exception.getResponse();
    return typeof response === 'string' ? { message: response } : response;
  }

  private code(value: string): string {
    return value
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .toUpperCase();
  }
}

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
  }
}
