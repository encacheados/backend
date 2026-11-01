/*
  Warnings:

  - A unique constraint covering the columns `[storage_path]` on the table `resources` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `original_name` to the `resources` table without a default value. This is not possible if the table is not empty.
  - Added the required column `size_bytes` to the `resources` table without a default value. This is not possible if the table is not empty.
  - Added the required column `uploaded_by` to the `resources` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "resources" ADD COLUMN     "original_name" TEXT NOT NULL,
ADD COLUMN     "size_bytes" INTEGER NOT NULL,
ADD COLUMN     "uploaded_by" UUID NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "resources_storage_path_key" ON "resources"("storage_path");

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "fk_resources_uploaded_by" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "resources" ADD CONSTRAINT "resources_size_bytes_check" CHECK ("size_bytes" > 0);