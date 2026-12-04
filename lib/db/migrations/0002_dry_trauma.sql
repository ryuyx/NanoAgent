CREATE TABLE `idp_ai_user_role` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`roleCode` varchar(32) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idp_ai_user_role_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_role_userId_roleCode_idx` UNIQUE(`userId`,`roleCode`)
);
--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` DROP INDEX `idp_ai_suggestion_code_unique`;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` DROP INDEX `suggestion_code_idx`;--> statement-breakpoint
ALTER TABLE `idp_ai_user` DROP INDEX `idp_ai_user_code_unique`;--> statement-breakpoint
ALTER TABLE `idp_ai_user_role` ADD CONSTRAINT `idp_ai_user_role_userId_idp_ai_user_id_fk` FOREIGN KEY (`userId`) REFERENCES `idp_ai_user`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `idp_ai_suggestion` DROP COLUMN `code`;--> statement-breakpoint
ALTER TABLE `idp_ai_user` DROP COLUMN `code`;--> statement-breakpoint

-- Backfill each existing user's single `role` value into the join table before
-- the column is dropped, so no existing role assignment is lost. Only codes
-- known to the role gating in app/(auth)/auth.ts are copied.
INSERT INTO `idp_ai_user_role` (`userId`, `roleCode`)
SELECT `id`, `role`
FROM `idp_ai_user`
WHERE `role` IS NOT NULL
  AND `role` IN ('user', 'advanced', 'admin');
--> statement-breakpoint

ALTER TABLE `idp_ai_user` DROP COLUMN `role`;