-- Las auditorías anteriores no guardaron a las personas, así que quedan en 0
ALTER TABLE "compliance_audits" ADD COLUMN "unique_member_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "compliance_audits" ALTER COLUMN "unique_member_count" DROP DEFAULT;
