import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FileCleanupWorker } from './file-cleanup.worker';
import { MaterialReleaseWorker } from './material-release.worker';

@Module({
  imports: [FilesModule, NotificationsModule],
  providers: [FileCleanupWorker, MaterialReleaseWorker],
  exports: [FileCleanupWorker, MaterialReleaseWorker],
})
export class WorkersModule {}
