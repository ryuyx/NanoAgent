CREATE TABLE `idp_ai_role` (
	`id` int AUTO_INCREMENT NOT NULL,
	`roleCode` varchar(128) NOT NULL,
	`label` varchar(128) NOT NULL,
	`description` text,
	`type` varchar(64) NOT NULL DEFAULT 'custom',
	`allowedTools` json NOT NULL,
	`allowedSkills` json NOT NULL,
	`maxMessagesPerHour` bigint NOT NULL,
	`isAdmin` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_role_id` PRIMARY KEY(`id`),
	CONSTRAINT `role_roleCode_idx` UNIQUE(`roleCode`)
);
--> statement-breakpoint
ALTER TABLE `idp_ai_user` ADD `rolesLocked` boolean DEFAULT false NOT NULL;