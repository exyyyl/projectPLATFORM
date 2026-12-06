import { Module } from '@nestjs/common';
import { RedisRateLimitStorage } from './redis-rate-limit.storage';

@Module({
  providers: [RedisRateLimitStorage],
  exports: [RedisRateLimitStorage],
})
export class RedisRateLimitModule {}
