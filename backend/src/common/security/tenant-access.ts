import { UserRole } from '@prisma/client';
import { JwtPayload } from '../decorators/current-user.decorator';

export function hasTenantAdminAccess(
  user: JwtPayload,
  tenantId: number,
): boolean {
  return (
    (user.role === UserRole.admin || user.role === UserRole.superadmin) &&
    user.tenantId === tenantId
  );
}
