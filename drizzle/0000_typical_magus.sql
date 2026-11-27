CREATE TABLE `listings` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`title` text NOT NULL,
	`company` text NOT NULL,
	`location` text NOT NULL,
	`regions` text NOT NULL,
	`tags` text NOT NULL,
	`detail` text NOT NULL,
	`url` text NOT NULL,
	`apply` text NOT NULL,
	`rate` text NOT NULL,
	`kind` text NOT NULL,
	`score` integer NOT NULL,
	`posted` integer NOT NULL,
	`seen` integer NOT NULL,
	`updated` integer NOT NULL,
	`expires` integer NOT NULL,
	`fingerprint` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `listing_posted` ON `listings` (`posted`);--> statement-breakpoint
CREATE INDEX `listing_fingerprint` ON `listings` (`fingerprint`);--> statement-breakpoint
CREATE TABLE `saved` (
	`fingerprint` text PRIMARY KEY NOT NULL,
	`added` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scans` (
	`id` text PRIMARY KEY NOT NULL,
	`started` integer NOT NULL,
	`finished` integer,
	`status` text NOT NULL,
	`inspected` integer DEFAULT 0 NOT NULL,
	`added` integer DEFAULT 0 NOT NULL,
	`reports` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `source_state` (
	`id` text PRIMARY KEY NOT NULL,
	`checked` integer NOT NULL,
	`success` integer NOT NULL,
	`next` integer NOT NULL,
	`cursor` text NOT NULL,
	`report` text NOT NULL
);
