CREATE TABLE `analytics_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_user_id` text NOT NULL,
	`kind` text NOT NULL,
	`captured_at` integer NOT NULL,
	`parameters_json` text NOT NULL,
	`payload_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_analytics_snapshots_owner_captured` ON `analytics_snapshots` (`owner_user_id`,`captured_at`);