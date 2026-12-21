-- Temporary, device-encrypted sessions. Removing a link or friendship revokes access.
CREATE TABLE IF NOT EXISTS "AgentShare" (
  "id" TEXT PRIMARY KEY,
  "hostId" TEXT NOT NULL REFERENCES "AssistantLink"("profileId") ON DELETE CASCADE ON UPDATE CASCADE,
  "friendshipId" TEXT NOT NULL REFERENCES "Friendship"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "guestId" TEXT NOT NULL,
  "expires" TIMESTAMP(3) NOT NULL,
  "heartbeat" TIMESTAMP(3) NOT NULL,
  "maxTurns" INTEGER NOT NULL,
  "cursor" INTEGER NOT NULL DEFAULT 0,
  "packets" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]
);
CREATE INDEX IF NOT EXISTS "AgentShare_expires_idx" ON "AgentShare"("expires");
CREATE INDEX IF NOT EXISTS "AgentShare_hostId_idx" ON "AgentShare"("hostId");
CREATE INDEX IF NOT EXISTS "AgentShare_friendshipId_idx" ON "AgentShare"("friendshipId");
