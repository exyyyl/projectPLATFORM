import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthModule } from './health/health.module';
import {
  AcademicModule,
  AdminModule,
  AssignmentsModule,
  AuditModule,
  ChatModule,
  CoursesModule,
  CourseTemplatesModule,
  FilesModule,
  GradesModule,
  NewsModule,
  NotificationsModule,
  SubmissionsModule,
  SuperadminModule,
  UsersModule,
  WorkersModule,
} from './modules';
import { PrismaModule } from './prisma/prisma.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { PlatformThrottlerGuard } from './common/guards/platform-throttler.guard';
import { validateEnvironment } from './common/config/environment.config';
import { RedisRateLimitModule } from './common/redis/redis-rate-limit.module';
import { RedisRateLimitStorage } from './common/redis/redis-rate-limit.storage';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    CommonModule,
    ThrottlerModule.forRootAsync({
      imports: [RedisRateLimitModule],
      inject: [RedisRateLimitStorage],
      useFactory: (storage: RedisRateLimitStorage) => ({
        throttlers: [{ ttl: 60_000, limit: 100 }],
        ...(storage.enabled ? { storage } : {}),
      }),
    }),
    PrismaModule,
    AuthModule,
    HealthModule,
    UsersModule,
    AcademicModule,
    AdminModule,
    CoursesModule,
    CourseTemplatesModule,
    AssignmentsModule,
    AuditModule,
    SubmissionsModule,
    SuperadminModule,
    GradesModule,
    ChatModule,
    NotificationsModule,
    FilesModule,
    NewsModule,
    WorkersModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: PlatformThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
