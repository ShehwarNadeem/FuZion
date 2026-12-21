-- Non-secret account metadata. Tokens and chat content never enter this table.
CREATE TABLE IF NOT EXISTS "AssistantLink" (
  "profileId" TEXT PRIMARY KEY REFERENCES "Profile"("id") ON DELETE CASCADE,
  "version" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "picture" INTEGER NOT NULL
);
