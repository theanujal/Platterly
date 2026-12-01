-- data-safe-approved: creates one new, empty table; its cascades delete only its own rows (a phone's push token) when that person, kitchen or session goes. No existing table changes.
-- CreateTable
CREATE TABLE "mobile_push_token" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "mobile_push_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mobile_push_token_token_key" ON "mobile_push_token"("token");

-- CreateIndex
CREATE INDEX "mobile_push_token_userId_organizationId_idx" ON "mobile_push_token"("userId", "organizationId");

-- CreateIndex
CREATE INDEX "mobile_push_token_sessionId_idx" ON "mobile_push_token"("sessionId");

-- AddForeignKey
ALTER TABLE "mobile_push_token" ADD CONSTRAINT "mobile_push_token_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_push_token" ADD CONSTRAINT "mobile_push_token_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_push_token" ADD CONSTRAINT "mobile_push_token_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

