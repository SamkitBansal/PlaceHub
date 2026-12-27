-- CreateEnum
CREATE TYPE "EmailProcessingStatus" AS ENUM ('PENDING', 'PROCESSED', 'REVIEW_REQUIRED', 'IGNORED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('ASSESSMENT', 'INTERVIEW', 'DEADLINE');

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "lastStatusAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Email" ADD COLUMN     "applicationId" TEXT,
ADD COLUMN     "extraction" JSONB,
ADD COLUMN     "processedAt" TIMESTAMP(3),
ADD COLUMN     "processingMessage" TEXT,
ADD COLUMN     "processingStatus" "EmailProcessingStatus" NOT NULL DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "emailId" TEXT,
    "type" "EventType" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "dateOnly" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Event_startsAt_idx" ON "Event"("startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Event_applicationId_type_startsAt_dateOnly_key" ON "Event"("applicationId", "type", "startsAt", "dateOnly");

-- CreateIndex
CREATE INDEX "Email_userId_processingStatus_receivedAt_idx" ON "Email"("userId", "processingStatus", "receivedAt");

-- AddForeignKey
ALTER TABLE "Email" ADD CONSTRAINT "Email_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE SET NULL ON UPDATE CASCADE;

