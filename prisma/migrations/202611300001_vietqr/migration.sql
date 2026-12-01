-- CreateTable
CREATE TABLE `payment_settings` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'bank_transfer',
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `bankBin` VARCHAR(6) NOT NULL DEFAULT '',
    `bankName` VARCHAR(191) NOT NULL DEFAULT '',
    `accountNumber` VARCHAR(19) NOT NULL DEFAULT '',
    `accountName` VARCHAR(191) NOT NULL DEFAULT '',
    `qrMode` VARCHAR(10) NOT NULL DEFAULT 'DYNAMIC',
    `staticQrUrl` VARCHAR(191) NULL,
    `instructions` TEXT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_transfers` (
    `paymentId` VARCHAR(191) NOT NULL,
    `bankBin` VARCHAR(6) NOT NULL,
    `bankName` VARCHAR(191) NOT NULL,
    `accountNumber` VARCHAR(19) NOT NULL,
    `accountName` VARCHAR(191) NOT NULL,
    `qrMode` VARCHAR(10) NOT NULL,
    `staticQrUrl` VARCHAR(191) NULL,
    `qrPayload` TEXT NOT NULL,
    `transferContent` VARCHAR(50) NOT NULL,
    `instructions` TEXT NOT NULL,
    `submittedAt` DATETIME(3) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedBy` VARCHAR(191) NULL,
    `reviewNote` TEXT NULL,
    `reconciliationSource` VARCHAR(191) NOT NULL DEFAULT 'MANUAL',

    UNIQUE INDEX `bank_transfers_transferContent_key`(`transferContent`),
    PRIMARY KEY (`paymentId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_receipts` (
    `id` VARCHAR(191) NOT NULL,
    `paymentId` VARCHAR(191) NOT NULL,
    `filename` VARCHAR(191) NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `size` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_receipts_filename_key`(`filename`),
    INDEX `payment_receipts_paymentId_createdAt_idx`(`paymentId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `bank_transfers` ADD CONSTRAINT `bank_transfers_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

