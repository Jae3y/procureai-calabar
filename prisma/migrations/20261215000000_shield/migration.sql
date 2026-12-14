-- ProcureAI Shield (TCC Hackathon 2026 sprint): the community scam-account registry and saved Shield verdicts.
CREATE TYPE "ScamReportStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

CREATE TABLE "ScamReport" (
    "id" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT,
    "vendorName" TEXT NOT NULL DEFAULT '',
    "what" TEXT NOT NULL,
    "amountLostNaira" INTEGER,
    "channel" TEXT NOT NULL,
    "reporterKey" TEXT NOT NULL,
    "status" "ScamReportStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScamReport_pkey" PRIMARY KEY ("id"),
    -- The registry only ever holds well-formed Nigerian account numbers and bounded text.
    CONSTRAINT "ScamReport_accountNumber_nuban" CHECK ("accountNumber" ~ '^[0-9]{10}$'),
    CONSTRAINT "ScamReport_what_length" CHECK (char_length("what") BETWEEN 1 AND 600),
    CONSTRAINT "ScamReport_channel" CHECK ("channel" IN ('web', 'whatsapp', 'ussd')),
    CONSTRAINT "ScamReport_amount" CHECK ("amountLostNaira" IS NULL OR "amountLostNaira" >= 0)
);

CREATE UNIQUE INDEX "ScamReport_accountNumber_reporterKey_key" ON "ScamReport"("accountNumber", "reporterKey");
CREATE INDEX "ScamReport_accountNumber_status_idx" ON "ScamReport"("accountNumber", "status");
CREATE INDEX "ScamReport_status_createdAt_idx" ON "ScamReport"("status", "createdAt");

CREATE TABLE "ShieldCheck" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "riskScore" INTEGER NOT NULL,
    "signals" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShieldCheck_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ShieldCheck_level" CHECK ("level" IN ('high_risk', 'caution', 'no_red_flags', 'not_enough_info')),
    CONSTRAINT "ShieldCheck_riskScore" CHECK ("riskScore" BETWEEN 0 AND 100)
);

CREATE INDEX "ShieldCheck_createdAt_idx" ON "ShieldCheck"("createdAt");
