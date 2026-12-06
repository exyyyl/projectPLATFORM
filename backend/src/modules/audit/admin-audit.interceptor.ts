import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  RequestMethod,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable, mergeMap } from 'rxjs';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import { AuditService } from './audit.service';

interface AdminRequest extends Request {
  user?: JwtPayload;
}

const readOnlyMethods = new Set<string>([
  RequestMethod[RequestMethod.GET],
  RequestMethod[RequestMethod.HEAD],
  RequestMethod[RequestMethod.OPTIONS],
]);

const entities: Record<string, string> = {
  users: 'User',
  groups: 'Group',
  disciplines: 'Discipline',
  news: 'News',
};

@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const user = request.user;
    const path = request.originalUrl.split('?')[0];
    const resource = this.readAdminResource(path);

    if (
      !user ||
      !resource ||
      readOnlyMethods.has(request.method.toUpperCase())
    ) {
      return next.handle();
    }

    const handler = context.getHandler().name;
    const action = `admin.${resource}.${handler}`;

    return next.handle().pipe(
      mergeMap(async (response: unknown) => {
        await this.auditService.recordSuccessfulAdminAction({
          tenantId: user.tenantId,
          userId: user.id,
          action,
          entity: entities[resource] ?? resource,
          entityId: this.readEntityId(response, request.params),
          ip: this.readIp(request),
          metadata: {
            method: request.method,
            path,
            params: { ...request.params },
            accountTenantId: user.accountTenantId,
            ...(user.tenantContextId
              ? { tenantContextId: user.tenantContextId }
              : {}),
          },
        });

        return response;
      }),
    );
  }

  private readAdminResource(path: string): string | null {
    const match = path.match(/\/api\/admin\/([^/]+)/);
    return match?.[1] ?? null;
  }

  private readEntityId(
    response: unknown,
    params: Record<string, string | string[]>,
  ): number | null {
    if (
      typeof response === 'object' &&
      response !== null &&
      'id' in response &&
      typeof response.id === 'number'
    ) {
      return response.id;
    }

    const rawParameter = params.id;
    const parameter = Array.isArray(rawParameter)
      ? rawParameter[0]
      : rawParameter;
    if (!parameter) return null;
    const parsed = Number(parameter);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }

  private readIp(request: AdminRequest): string | null {
    const forwarded = request.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0]?.trim() || null;
    }
    if (Array.isArray(forwarded)) {
      return forwarded[0]?.trim() || null;
    }
    return request.ip || request.socket.remoteAddress || null;
  }
}
