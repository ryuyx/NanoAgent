ALTER TABLE `idp_ai_message_v2` DROP FOREIGN KEY `idp_ai_message_v2_chatId_idp_ai_chat_id_fk`;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` DROP FOREIGN KEY `idp_ai_stream_chatId_idp_ai_chat_id_fk`;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` DROP FOREIGN KEY `idp_ai_vote_v2_chatId_idp_ai_chat_id_fk`;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` DROP FOREIGN KEY `idp_ai_vote_v2_messageId_idp_ai_message_v2_id_fk`;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` DROP FOREIGN KEY `suggestion_document_fk`;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` DROP INDEX `chat_code_idx`;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` DROP INDEX `idp_ai_chat_code_unique`;--> statement-breakpoint
ALTER TABLE `idp_ai_document` DROP INDEX `document_code_idx`;--> statement-breakpoint
ALTER TABLE `idp_ai_document` DROP INDEX `idp_ai_document_code_unique`;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` DROP INDEX `message_code_idx`;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` DROP INDEX `idp_ai_message_v2_code_unique`;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` DROP INDEX `stream_code_idx`;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` DROP INDEX `idp_ai_stream_code_unique`;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` ADD COLUMN `chatId_new` varchar(64) NULL;--> statement-breakpoint
UPDATE `idp_ai_message_v2` m JOIN `idp_ai_chat` c ON m.`chatId` = c.`id` SET m.`chatId_new` = c.`code`;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` MODIFY COLUMN `id` int NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` DROP PRIMARY KEY;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` DROP COLUMN `id`;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` CHANGE COLUMN `code` `id` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_chat` ADD PRIMARY KEY (`id`);--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` MODIFY COLUMN `id` int NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` DROP PRIMARY KEY;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` DROP INDEX `message_chat_idx`;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` DROP COLUMN `id`;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` CHANGE COLUMN `code` `id` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` DROP COLUMN `chatId`;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` CHANGE COLUMN `chatId_new` `chatId` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` ADD PRIMARY KEY (`id`);--> statement-breakpoint
CREATE INDEX `message_chat_idx` ON `idp_ai_message_v2` (`chatId`);--> statement-breakpoint
ALTER TABLE `idp_ai_document` DROP INDEX `document_id_createdAt_uq`;--> statement-breakpoint
ALTER TABLE `idp_ai_document` MODIFY COLUMN `id` int NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_document` DROP PRIMARY KEY;--> statement-breakpoint
ALTER TABLE `idp_ai_document` DROP COLUMN `id`;--> statement-breakpoint
ALTER TABLE `idp_ai_document` CHANGE COLUMN `code` `id` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_document` ADD PRIMARY KEY (`id`);--> statement-breakpoint
ALTER TABLE `idp_ai_document` ADD UNIQUE INDEX `document_id_createdAt_uq` (`id`, `createdAt`);--> statement-breakpoint
ALTER TABLE `idp_ai_stream` MODIFY COLUMN `id` int NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` DROP PRIMARY KEY;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` DROP COLUMN `id`;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` CHANGE COLUMN `code` `id` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` ADD PRIMARY KEY (`id`);--> statement-breakpoint
ALTER TABLE `idp_ai_stream` MODIFY COLUMN `chatId` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` MODIFY COLUMN `chatId` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` MODIFY COLUMN `messageId` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` MODIFY COLUMN `documentId` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` ADD CONSTRAINT `idp_ai_message_v2_chatId_idp_ai_chat_id_fk` FOREIGN KEY (`chatId`) REFERENCES `idp_ai_chat`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` ADD CONSTRAINT `idp_ai_stream_chatId_idp_ai_chat_id_fk` FOREIGN KEY (`chatId`) REFERENCES `idp_ai_chat`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` ADD CONSTRAINT `idp_ai_vote_v2_chatId_idp_ai_chat_id_fk` FOREIGN KEY (`chatId`) REFERENCES `idp_ai_chat`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` ADD CONSTRAINT `idp_ai_vote_v2_messageId_idp_ai_message_v2_id_fk` FOREIGN KEY (`messageId`) REFERENCES `idp_ai_message_v2`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` ADD CONSTRAINT `suggestion_document_fk` FOREIGN KEY (`documentId`,`documentCreatedAt`) REFERENCES `idp_ai_document`(`id`,`createdAt`) ON DELETE no action ON UPDATE no action