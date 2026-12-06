import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { TokenPayload } from '../../auth/interfaces/token-payload';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SelectTenantContextDto } from './dto';

@Injectable()
export class SuperadminService {
  private readonly contextTtlSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly auditService: AuditService,
  ) {
    const configured = Number(
      this.config.get<string>('SUPERADMIN_CONTEXT_TTL_SECONDS', '900'),
    );
    this.contextTtlSeconds =
      Number.isInteger(configured) && configured >= 60 && configured <= 3600
        ? configured
        : 900;
  }

  async listTenants() {
    const tenants = await this.prisma.tenant.findMany({
      include: {
        _count: {
          select: { users: true, groups: true, disciplines: true, news: true },
        },
      },
      orderBy: { id: 'asc' },
    });
    return tenants.map(({ _count, ...tenant }) => ({
      ...tenant,
      counts: _count,
    }));
  }

  async getContext(user: JwtPayload) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: { id: true, name: true, domain: true, isActive: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    let expiresAt: Date | null = null;
    if (user.tenantContextId) {
      const session = await this.prisma.tenantContextSession.findUnique({
        where: { id: user.tenantContextId },
        select: { expiresAt: true },
      });
      expiresAt = session?.expiresAt ?? null;
    }

    return {
      active: user.tenantContextId !== undefined,
      accountTenantId: user.accountTenantId,
      tenant,
      expiresAt,
    };
  }

  async enterContext(
    user: JwtPayload,
    dto: SelectTenantContextDto,
    ip: string | null,
  ) {
    const [account, tenant] = await Promise.all([
      this.findSuperadminAccount(user.id),
      this.prisma.tenant.findFirst({
        where: { id: dto.tenantId, isActive: true },
        select: { id: true, name: true, domain: true, isActive: true },
      }),
    ]);
    if (!tenant) throw new NotFoundException('Active tenant not found');

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.contextTtlSeconds * 1000);
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.tenantContextSession.updateMany({
        where: {
          superadminId: account.id,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });
      return tx.tenantContextSession.create({
        data: {
          superadminId: account.id,
          tenantId: tenant.id,
          expiresAt,
        },
      });
    });
    const accessToken = await this.jwt.signAsync(
      {
        sub: account.id,
        email: account.email,
        role: account.role,
        tenantId: tenant.id,
        accountTenantId: account.tenantId,
        tenantContextId: session.id,
        tokenType: 'access',
        jti: randomUUID(),
      } satisfies TokenPayload,
      { expiresIn: this.contextTtlSeconds },
    );

    await this.auditService.recordSuccessfulAdminAction({
      tenantId: tenant.id,
      userId: account.id,
      action: 'superadmin.tenantContext.enter',
      entity: 'Tenant',
      entityId: tenant.id,
      ip,
      metadata: {
        tenantContextId: session.id,
        accountTenantId: account.tenantId,
      },
    });

    return {
      accessToken,
      context: {
        active: true,
        accountTenantId: account.tenantId,
        tenant,
        expiresAt,
      },
    };
  }

  async leaveContext(user: JwtPayload, ip: string | null) {
    if (!user.tenantContextId) {
      throw new BadRequestException('Tenant context is not active');
    }
    const account = await this.findSuperadminAccount(user.id);
    const revoked = await this.prisma.tenantContextSession.updateMany({
      where: {
        id: user.tenantContextId,
        superadminId: user.id,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) {
      throw new UnauthorizedException('Tenant context is unavailable');
    }

    const accessToken = await this.jwt.signAsync({
      sub: account.id,
      email: account.email,
      role: account.role,
      tenantId: account.tenantId,
      tokenType: 'access',
      jti: randomUUID(),
    } satisfies TokenPayload);

    await this.auditService.recordSuccessfulAdminAction({
      tenantId: user.tenantId,
      userId: account.id,
      action: 'superadmin.tenantContext.leave',
      entity: 'Tenant',
      entityId: user.tenantId,
      ip,
      metadata: {
        tenantContextId: user.tenantContextId,
        accountTenantId: account.tenantId,
      },
    });

    return { accessToken };
  }

  private async findSuperadminAccount(userId: number) {
    const account = await this.prisma.user.findFirst({
      where: {
        id: userId,
        role: UserRole.superadmin,
        isActive: true,
        tenant: { isActive: true },
      },
      select: {
        id: true,
        tenantId: true,
        email: true,
        role: true,
      },
    });
    if (!account) {
      throw new UnauthorizedException('Superadmin account is unavailable');
    }
    return account;
  }
}
