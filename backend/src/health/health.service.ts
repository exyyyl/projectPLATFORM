import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RedisRateLimitStorage } from '../common/redis/redis-rate-limit.storage';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisRateLimitStorage,
  ) {}

  liveness() {
    return {
      status: 'ok',
      check: 'liveness',
      timestamp: new Date().toISOString(),
    };
  }

  async readiness() {
    const startedAt = process.hrtime.bigint();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database is unavailable');
    }
    const database = { status: 'up', latencyMs: this.elapsedMs(startedAt) };
    const redisStartedAt = process.hrtime.bigint();
    await this.redis.ping();

    return {
      status: 'ok',
      check: 'readiness',
      dependencies: {
        database,
        ...(this.redis.enabled
          ? {
              redis: {
                status: 'up',
                latencyMs: this.elapsedMs(redisStartedAt),
              },
            }
          : {}),
      },
      timestamp: new Date().toISOString(),
    };
  }

  private elapsedMs(startedAt: bigint) {
    return (
      Math.round(Number(process.hrtime.bigint() - startedAt) / 10_000) / 100
    );
  }
}
