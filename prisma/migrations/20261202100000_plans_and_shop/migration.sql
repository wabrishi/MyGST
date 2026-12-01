-- Plans (Free / Business / Enterprise) and the Plugin shop.
ALTER TABLE `company`
    ADD COLUMN `plan` ENUM('FREE', 'BUSINESS', 'ENTERPRISE') NOT NULL DEFAULT 'FREE',
    ADD COLUMN `planCycle` ENUM('MONTHLY', 'YEARLY') NULL,
    ADD COLUMN `planEndsAt` DATETIME(3) NULL,
    ADD COLUMN `trialEndsAt` DATETIME(3) NULL;

-- Every existing company starts a 30-day Business trial today.
UPDATE `company` SET `trialEndsAt` = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 30 DAY);

ALTER TABLE `plugin`
    ADD COLUMN `price` INTEGER NULL,
    ADD COLUMN `shopBlurb` VARCHAR(500) NULL;

ALTER TABLE `company_plugin`
    ADD COLUMN `purchasedAt` DATETIME(3) NULL,
    ADD COLUMN `planLapsed` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `billing_request` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `kind` ENUM('PLAN', 'PLUGIN') NOT NULL,
    `pluginId` VARCHAR(64) NULL,
    `cycle` ENUM('MONTHLY', 'YEARLY') NULL,
    `amount` INTEGER NOT NULL,
    `status` ENUM('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `reference` VARCHAR(100) NOT NULL DEFAULT '',
    `customerNote` VARCHAR(500) NOT NULL DEFAULT '',
    `adminNote` VARCHAR(500) NOT NULL DEFAULT '',
    `requestedBy` VARCHAR(191) NOT NULL,
    `decidedBy` VARCHAR(191) NULL,
    `decidedAt` DATETIME(3) NULL,
    `periodEndsAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `billing_request_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `billing_request_companyId_createdAt_idx`(`companyId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `billing_request` ADD CONSTRAINT `billing_request_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `company`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
