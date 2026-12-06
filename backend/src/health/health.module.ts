import { Module } from '@nestjs/common';
import { RedisRateLimitModule } from '../common/redis/redis-rate-limit.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [RedisRateLimitModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
