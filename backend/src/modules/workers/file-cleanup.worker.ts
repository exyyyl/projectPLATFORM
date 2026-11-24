import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { FilesService } from '../files/files.service';

@Injectable()
export class FileCleanupWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(FileCleanupWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly files: FilesService) {}

  onApplicationBootstrap() {
    if (process.env.FILE_CLEANUP_WORKER_ENABLED === 'false') return;
    const intervalMs = this.readPositiveInt(
      process.env.FILE_CLEANUP_WORKER_INTERVAL_MS,
      60_000,
    );
    this.timer = setInterval(() => void this.runSafely(), intervalMs);
    this.timer.unref();
    void this.runSafely();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async cleanupDue(now = new Date(), batchSize = 50) {
    return this.files.processCleanupBatch(now, batchSize);
  }

  private async runSafely() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.cleanupDue();
      if (result.scanned) {
        this.logger.log(
          `File cleanup: scanned=${result.scanned}, deleted=${result.deleted}, cancelled=${result.cancelled}, failed=${result.failed}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`File cleanup cycle failed: ${message}`);
    } finally {
      this.running = false;
    }
  }

  private readPositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  }
}
