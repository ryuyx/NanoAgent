CREATE TABLE `idp_ai_guest_ip` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ipHash` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_guest_ip_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `idp_ai_user` ADD `guestToken` varchar(64);--> statement-breakpoint
ALTER TABLE `idp_ai_user` ADD CONSTRAINT `user_guestToken_idx` UNIQUE(`guestToken`);--> statement-breakpoint
ALTER TABLE `idp_ai_guest_ip` ADD CONSTRAINT `idp_ai_guest_ip_userId_idp_ai_user_id_fk` FOREIGN KEY (`userId`) REFERENCES `idp_ai_user`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `guest_ip_hash_created_idx` ON `idp_ai_guest_ip` (`ipHash`,`createdAt`);
