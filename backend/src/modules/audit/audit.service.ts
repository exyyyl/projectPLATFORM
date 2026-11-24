import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditLogQueryDto } from './dto';

interface SuccessfulAdminAction {
  tenantId: number;
  userId: number;
  action: string;
  entity: string;
  entityId: number | null;
  ip: string | null;
  metadata: Prisma.InputJsonObject;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async recordSuccessfulAdminAction(input: SuccessfulAdminAction) {
    try {
      await this.prisma.auditLog.create({
        data: input,
      });
    } catch (error) {
      const trace = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Could not persist audit action ${input.action} for user ${input.userId}`,
        trace,
      );
    }
  }

  async findAll(tenantId: number, query: AuditLogQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      tenantId,
      action: query.action,
      entity: query.entity,
      userId: query.userId,
      createdAt:
        query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
    };
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: {
          user: {
            select: { id: true, email: true, fullName: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }
}
