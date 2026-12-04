CREATE TABLE `idp_ai_case` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`category` varchar(128) NOT NULL,
	`tags` json NOT NULL,
	`messages` json NOT NULL,
	`chatId` varchar(64),
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_case_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `idp_ai_case` ADD CONSTRAINT `idp_ai_case_createdBy_idp_ai_user_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `idp_ai_user`(`id`) ON DELETE no action ON UPDATE no action;