-- One live unpaid draft per email + nationality + visa inside the reuse window.
-- The key is a hash. Raw email is not stored in this column.
-- Additive: nullable column, partial unique index. No drop.

ALTER TABLE "application_party" ADD COLUMN "draft_reuse_key" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "application_party_draft_reuse_key_uidx"
  ON "application_party" ("draft_reuse_key")
  WHERE "draft_reuse_key" IS NOT NULL;
