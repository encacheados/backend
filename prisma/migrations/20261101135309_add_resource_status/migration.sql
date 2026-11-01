-- CreateEnum
CREATE TYPE "resource_status" AS ENUM ('pending', 'ready');

-- AlterTable
ALTER TABLE "resources" ADD COLUMN     "status" "resource_status" NOT NULL DEFAULT 'pending';
