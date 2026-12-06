import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  SkipThrottle,
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import request from 'supertest';
import { App } from 'supertest/types';
import { RedisRateLimitStorage } from '../src/common/redis/redis-rate-limit.storage';

@Controller()
class ProbeController {
  @Get('limited')
  limited() {
    return { status: 'ok' };
  }

  @Get('health')
  @SkipThrottle()
  health() {
    return { status: 'ok' };
  }
}

const redisUrl = process.env.REDIS_TEST_URL;
const describeWithRedis = redisUrl ? describe : describe.skip;

describeWithRedis('Redis rate limiting across backend instances', () => {
  jest.setTimeout(15_000);
  const apps: INestApplication<App>[] = [];
  const prefix = `e2e-${randomUUID()}`;

  async function startInstance() {
    const storage = new RedisRateLimitStorage(
      new ConfigService({
        REDIS_URL: redisUrl,
        REDIS_RATE_LIMIT_PREFIX: prefix,
      }),
    );
    const module = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 15_000, limit: 2 }],
          storage,
        }),
      ],
      controllers: [ProbeController],
      providers: [
        { provide: RedisRateLimitStorage, useValue: storage },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    }).compile();
    const app = module.createNestApplication<INestApplication<App>>();
    apps.push(app);
    await app.init();

    const deadline = Date.now() + 5_000;
    for (;;) {
      try {
        await storage.ping();
        return { app, storage };
      } catch (error) {
        if (Date.now() >= deadline) throw error;
        await setTimeout(50);
      }
    }
  }

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('shares one quota and returns Retry-After across instances', async () => {
    const first = await startInstance();
    const second = await startInstance();
    const apiA = request(first.app.getHttpServer());
    const apiB = request(second.app.getHttpServer());

    await apiA.get('/limited').expect(200).expect('X-RateLimit-Remaining', '1');
    await apiB.get('/limited').expect(200).expect('X-RateLimit-Remaining', '0');
    await apiA.get('/limited').expect(429).expect('Retry-After', /^\d+$/);
    await apiB.get('/limited').expect(429).expect('Retry-After', /^\d+$/);
  });

  it('fails closed while liveness stays available', async () => {
    const { app, storage } = await startInstance();
    storage.onApplicationShutdown();
    const api = request(app.getHttpServer());

    await api.get('/limited').expect(503);
    await api.get('/health').expect(200);
  });
});
