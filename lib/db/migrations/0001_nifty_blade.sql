ALTER TABLE `idp_ai_chat` ADD `deletedAt` timestamp;--> statement-breakpoint
ALTER TABLE `idp_ai_message_v2` ADD `deletedAt` timestamp;--> statement-breakpoint
ALTER TABLE `idp_ai_user` ADD `role` varchar(32) DEFAULT 'user' NOT NULL;