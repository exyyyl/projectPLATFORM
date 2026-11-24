import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { CourseStatus, MaterialReleaseStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class MaterialReleaseWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(MaterialReleaseWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.MATERIAL_RELEASE_WORKER_ENABLED === 'false') return;
    const intervalMs = this.readPositiveInt(
      process.env.MATERIAL_RELEASE_WORKER_INTERVAL_MS,
      30_000,
    );
    this.timer = setInterval(() => void this.runSafely(), intervalMs);
    this.timer.unref();
    void this.runSafely();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async publishDue(now = new Date(), batchSize = 100) {
    const candidates = await this.prisma.materialRelease.findMany({
      where: {
        status: MaterialReleaseStatus.scheduled,
        scheduledAt: { lte: now },
        material: { course: { status: CourseStatus.published } },
      },
      select: { id: true },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      take: Math.min(Math.max(batchSize, 1), 500),
    });
    let published = 0;
    let notifications = 0;
    for (const { id } of candidates) {
      const claimed = await this.prisma.materialRelease.updateMany({
        where: {
          id,
          status: MaterialReleaseStatus.scheduled,
          scheduledAt: { lte: now },
          material: { course: { status: CourseStatus.published } },
        },
        data: {
          status: MaterialReleaseStatus.published,
          publishedAt: now,
        },
      });
      if (claimed.count !== 1) continue;
      try {
        notifications += await this.notifications.notifyMaterialPublished(id);
        published += 1;
      } catch (error) {
        await this.prisma.materialRelease.updateMany({
          where: {
            id,
            status: MaterialReleaseStatus.published,
            publishedAt: now,
            notifiedAt: null,
          },
          data: {
            status: MaterialReleaseStatus.scheduled,
            publishedAt: null,
          },
        });
        throw error;
      }
    }
    return { scanned: candidates.length, published, notifications };
  }

  private async runSafely() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.publishDue();
      if (result.published) {
        this.logger.log(
          `Published ${result.published} material release(s), created ${result.notifications} notification(s)`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Material release cycle failed: ${message}`);
    } finally {
      this.running = false;
    }
  }

  private readPositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  }
}
