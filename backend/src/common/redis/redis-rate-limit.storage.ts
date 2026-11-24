import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';

const incrementWithExpiry = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl >= 0 then
  return {tonumber(redis.call('GET', KEYS[2])), 0, math.max(1, blockTtl)}
end

local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end

if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], hits, 'PX', ARGV[3])
  redis.call('DEL', KEYS[1])
  return {hits, 0, tonumber(ARGV[3])}
end

return {hits, redis.call('PTTL', KEYS[1]), 0}
`;

@Injectable()
export class RedisRateLimitStorage
  implements ThrottlerStorage, OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(RedisRateLimitStorage.name);
  private readonly client?: Redis;
  private readonly prefix: string;

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL');
    this.prefix = config.get<string>('REDIS_RATE_LIMIT_PREFIX', 'platform');
    if (url) {
      this.client = new Redis(url, {
        lazyConnect: true,
        enableOfflineQueue: false,
        autoResendUnfulfilledCommands: false,
        connectTimeout: 2_000,
        commandTimeout: 1_000,
        maxRetriesPerRequest: 0,
        retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
      });
      this.client.on('ready', () => {
        this.logger.log('Redis rate limit storage ready');
      });
    }
  }

  get enabled() {
    return this.client !== undefined;
  }

  onModuleInit() {
    void this.client?.connect().catch(() => {});
  }

  onApplicationShutdown() {
    this.client?.disconnect();
  }

  async ping() {
    if (!this.client) return;
    try {
      await this.client.ping();
    } catch {
      throw new ServiceUnavailableException(
        'Rate limit storage is unavailable',
      );
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ) {
    const bucket = `${this.prefix}:rate-limit:{${key}}`;
    try {
      if (!this.client) throw new Error('Redis client is not configured');
      const result = (await this.client.eval(
        incrementWithExpiry,
        2,
        `${bucket}:hits`,
        `${bucket}:block`,
        ttl,
        limit,
        blockDuration,
      )) as [number, number, number];
      const [totalHits, windowMs, blockMs] = result;
      return {
        totalHits,
        timeToExpire: Math.ceil(windowMs / 1000),
        isBlocked: blockMs > 0,
        timeToBlockExpire: Math.ceil(blockMs / 1000),
      };
    } catch {
      throw new ServiceUnavailableException(
        'Rate limit storage is unavailable',
      );
    }
  }
}
