-- Notification system: in-app + email notifications, super admin settings, user preferences, announcements.
CREATE TABLE `notification` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `type` VARCHAR(40) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `body` TEXT NOT NULL,
    `url` VARCHAR(500) NULL,
    `vars` JSON NULL,
    `inApp` BOOLEAN NOT NULL DEFAULT true,
    `readAt` DATETIME(3) NULL,
    `emailStatus` ENUM('NONE', 'PENDING', 'SENDING', 'SENT', 'FAILED') NOT NULL DEFAULT 'NONE',
    `emailError` VARCHAR(300) NULL,
    `emailAttempts` INTEGER NOT NULL DEFAULT 0,
    `emailAt` DATETIME(3) NULL,
    `broadcastId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notification_userId_inApp_readAt_createdAt_idx`(`userId`, `inApp`, `readAt`, `createdAt`),
    INDEX `notification_emailStatus_createdAt_idx`(`emailStatus`, `createdAt`),
    INDEX `notification_createdAt_idx`(`createdAt`),
    INDEX `notification_broadcastId_idx`(`broadcastId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `notification_setting` (
    `type` VARCHAR(40) NOT NULL,
    `inApp` BOOLEAN NOT NULL,
    `email` BOOLEAN NOT NULL,
    `audience` VARCHAR(10) NOT NULL,
    `userCanMute` BOOLEAN NOT NULL,
    `titleOverride` VARCHAR(200) NULL,
    `bodyOverride` TEXT NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `notification_pref` (
    `userId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(40) NOT NULL,
    `inApp` BOOLEAN NOT NULL,
    `email` BOOLEAN NOT NULL,

    PRIMARY KEY (`userId`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `notification_broadcast` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `body` TEXT NOT NULL,
    `url` VARCHAR(500) NULL,
    `audience` JSON NOT NULL,
    `inApp` BOOLEAN NOT NULL,
    `email` BOOLEAN NOT NULL,
    `sentBy` VARCHAR(191) NOT NULL,
    `recipients` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notification_broadcast_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `notification` ADD CONSTRAINT `notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `notification_pref` ADD CONSTRAINT `notification_pref_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
