CREATE TABLE `showtime_automation` (
  `id` VARCHAR(32) NOT NULL DEFAULT 'default',
  `enabled` BOOLEAN NOT NULL DEFAULT false,
  `config` JSON NOT NULL,
  `revision` INTEGER NOT NULL DEFAULT 0,
  `leaseToken` VARCHAR(36) NULL,
  `leaseUntil` DATETIME(3) NULL,
  `nextRunAt` DATETIME(3) NULL,
  `lastRunAt` DATETIME(3) NULL,
  `lastFinishedAt` DATETIME(3) NULL,
  `lastCreated` INTEGER NOT NULL DEFAULT 0,
  `lastSkipped` INTEGER NOT NULL DEFAULT 0,
  `lastError` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
