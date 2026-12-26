/*
  Warnings:

  - You are about to drop the column `description` on the `Application` table. All the data in the column will be lost.
  - You are about to drop the column `jobLink` on the `Application` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "ApplicationSource" AS ENUM ('MANUAL', 'GMAIL');

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'ACCEPTED';

-- AlterTable
ALTER TABLE "Application" DROP COLUMN "description",
DROP COLUMN "jobLink",
ADD COLUMN     "jobUrl" TEXT,
ADD COLUMN     "source" "ApplicationSource" NOT NULL DEFAULT 'MANUAL';

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "previousStatus" "ApplicationStatus",
    "newStatus" "ApplicationStatus" NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusHistory_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
