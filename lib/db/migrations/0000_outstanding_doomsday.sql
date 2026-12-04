CREATE TABLE `idp_ai_chat` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`title` text NOT NULL,
	`userId` int NOT NULL,
	`visibility` varchar(16) NOT NULL DEFAULT 'private',
	CONSTRAINT `idp_ai_chat_id` PRIMARY KEY(`id`),
	CONSTRAINT `idp_ai_chat_code_unique` UNIQUE(`code`),
	CONSTRAINT `chat_code_idx` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `idp_ai_document` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`title` text NOT NULL,
	`content` text,
	`kind` varchar(16) NOT NULL DEFAULT 'text',
	`userId` int NOT NULL,
	CONSTRAINT `idp_ai_document_id` PRIMARY KEY(`id`),
	CONSTRAINT `idp_ai_document_code_unique` UNIQUE(`code`),
	CONSTRAINT `document_code_idx` UNIQUE(`code`),
	CONSTRAINT `document_id_createdAt_uq` UNIQUE(`id`,`createdAt`)
);
--> statement-breakpoint
CREATE TABLE `idp_ai_message_v2` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`chatId` int NOT NULL,
	`role` varchar(32) NOT NULL,
	`parts` json NOT NULL,
	`attachments` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_message_v2_id` PRIMARY KEY(`id`),
	CONSTRAINT `idp_ai_message_v2_code_unique` UNIQUE(`code`),
	CONSTRAINT `message_code_idx` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `idp_ai_stream` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`chatId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_stream_id` PRIMARY KEY(`id`),
	CONSTRAINT `idp_ai_stream_code_unique` UNIQUE(`code`),
	CONSTRAINT `stream_code_idx` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `idp_ai_suggestion` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`documentId` int NOT NULL,
	`documentCreatedAt` timestamp NOT NULL,
	`originalText` text NOT NULL,
	`suggestedText` text NOT NULL,
	`description` text,
	`isResolved` boolean NOT NULL DEFAULT false,
	`userId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_suggestion_id` PRIMARY KEY(`id`),
	CONSTRAINT `idp_ai_suggestion_code_unique` UNIQUE(`code`),
	CONSTRAINT `suggestion_code_idx` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `idp_ai_user` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`email` varchar(128) NOT NULL,
	`workNumber` varchar(64),
	`phone` varchar(32),
	`name` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_user_id` PRIMARY KEY(`id`),
	CONSTRAINT `idp_ai_user_code_unique` UNIQUE(`code`),
	CONSTRAINT `user_email_idx` UNIQUE(`email`),
	CONSTRAINT `user_workNumber_idx` UNIQUE(`workNumber`)
);
--> statement-breakpoint
CREATE TABLE `idp_ai_vote_v2` (
	`chatId` int NOT NULL,
	`messageId` int NOT NULL,
	`isUpvoted` boolean NOT NULL,
	CONSTRAINT `idp_ai_vote_v2_chatId_messageId_pk` PRIMARY KEY(`chatId`,`messageId`)
);
--> statement-breakpoint
ALTER TABLE `idp_ai_chat` ADD CONSTRAINT `idp_ai_chat_userId_idp_ai_user_id_fk` FOREIGN KEY (`userId`) REFERENCES `idp_ai_user`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_document` ADD CONSTRAINT `idp_ai_document_userId_idp_ai_user_id_fk` FOREIGN KEY (`userId`) REFERENCES `idp_ai_user`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` ADD CONSTRAINT `idp_ai_message_v2_chatId_idp_ai_chat_id_fk` FOREIGN KEY (`chatId`) REFERENCES `idp_ai_chat`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_stream` ADD CONSTRAINT `idp_ai_stream_chatId_idp_ai_chat_id_fk` FOREIGN KEY (`chatId`) REFERENCES `idp_ai_chat`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` ADD CONSTRAINT `idp_ai_suggestion_userId_idp_ai_user_id_fk` FOREIGN KEY (`userId`) REFERENCES `idp_ai_user`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` ADD CONSTRAINT `suggestion_document_fk` FOREIGN KEY (`documentId`,`documentCreatedAt`) REFERENCES `idp_ai_document`(`id`,`createdAt`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` ADD CONSTRAINT `idp_ai_vote_v2_chatId_idp_ai_chat_id_fk` FOREIGN KEY (`chatId`) REFERENCES `idp_ai_chat`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_vote_v2` ADD CONSTRAINT `idp_ai_vote_v2_messageId_idp_ai_message_v2_id_fk` FOREIGN KEY (`messageId`) REFERENCES `idp_ai_message_v2`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `message_chat_idx` ON `idp_ai_message_v2` (`chatId`);