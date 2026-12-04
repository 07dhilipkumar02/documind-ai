-- CreateEnum
CREATE TYPE "Feedback" AS ENUM ('UP', 'DOWN');

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "feedback" "Feedback",
ADD COLUMN     "grounded" BOOLEAN,
ADD COLUMN     "inputTokens" INTEGER,
ADD COLUMN     "latencyMs" INTEGER,
ADD COLUMN     "model" TEXT,
ADD COLUMN     "outputTokens" INTEGER,
ADD COLUMN     "stopped" BOOLEAN NOT NULL DEFAULT false;
