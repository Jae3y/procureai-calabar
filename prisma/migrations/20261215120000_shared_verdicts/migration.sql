-- Shareable Shield verdicts. Additive only: one nullable column and one new table.
ALTER TABLE "ShieldCheck" ADD COLUMN "price" JSONB;

CREATE TABLE "SharedVerdict" (
    "id" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "riskScore" INTEGER NOT NULL,
    "flags" JSONB NOT NULL,
    "price" JSONB,
    "deleteTokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedVerdict_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SharedVerdict_checkId_key" ON "SharedVerdict"("checkId");
CREATE INDEX "SharedVerdict_expiresAt_idx" ON "SharedVerdict"("expiresAt");
