BEGIN;
ALTER TABLE "StatusHistory" ADD COLUMN label TEXT;
UPDATE "StatusHistory" SET label = 'Previous workflow: ' || coalesce("previousStatus"::text || ' → ', '') || "newStatus"::text;
ALTER TYPE "ApplicationStatus" RENAME TO "OldStage";
CREATE TYPE "ApplicationStatus" AS ENUM ('AVAILABLE','ASSESSMENT','INTERVIEW','ACCEPTED','REJECTED');
CREATE FUNCTION pg_temp.stage(s text) RETURNS "ApplicationStatus" LANGUAGE SQL IMMUTABLE STRICT AS $$
 SELECT (CASE WHEN s IN ('APPLIED','SHORTLISTED') THEN 'AVAILABLE' WHEN s='OFFER' THEN 'ACCEPTED' WHEN s='WITHDRAWN' THEN 'REJECTED' ELSE s END)::"ApplicationStatus"
$$;
ALTER TABLE "Application" ALTER COLUMN status DROP DEFAULT;
UPDATE "Application" SET notes=concat_ws(E'\n',notes,'Previous stage: '||status::text||'. Verify current availability or outcome.')
 WHERE status::text IN ('APPLIED','SHORTLISTED','OFFER','WITHDRAWN');
ALTER TABLE "Application" ALTER COLUMN status TYPE "ApplicationStatus" USING pg_temp.stage(status::text);
ALTER TABLE "Application" ALTER COLUMN status SET DEFAULT 'AVAILABLE';
ALTER TABLE "StatusHistory" ALTER COLUMN "previousStatus" TYPE "ApplicationStatus" USING pg_temp.stage("previousStatus"::text),
 ALTER COLUMN "newStatus" TYPE "ApplicationStatus" USING pg_temp.stage("newStatus"::text);
DROP TYPE "OldStage";
CREATE TEMP TABLE mappings ON COMMIT DROP AS
 SELECT id,first_value(id) OVER (PARTITION BY "userId",lower(trim(regexp_replace(company,'[[:space:]]+',' ','g')))
 ORDER BY coalesce("lastStatusAt","updatedAt") DESC,id) AS keeper FROM "Application";
UPDATE "Application" a SET notes=concat_ws(E'\n',a.notes,'Merged earlier cards (original details):',d.details)
FROM (SELECT keeper,string_agg(to_jsonb(b)::text,E'\n') details FROM mappings m JOIN "Application" b ON b.id=m.id WHERE m.id<>keeper GROUP BY keeper) d WHERE a.id=d.keeper;
UPDATE "Email" e SET "applicationId"=m.keeper FROM mappings m WHERE e."applicationId"=m.id AND m.id<>m.keeper;
UPDATE "StatusHistory" h SET "applicationId"=m.keeper FROM mappings m WHERE h."applicationId"=m.id AND m.id<>m.keeper;
DELETE FROM "Event" WHERE id IN (SELECT eid FROM (SELECT e.id eid,row_number() OVER (PARTITION BY keeper,type,"startsAt","dateOnly" ORDER BY e.id) n FROM "Event" e JOIN mappings m ON m.id=e."applicationId") t WHERE n>1);
UPDATE "Event" e SET "applicationId"=m.keeper FROM mappings m WHERE e."applicationId"=m.id AND m.id<>m.keeper;
DELETE FROM "Application" a USING mappings m WHERE a.id=m.id AND m.id<>m.keeper;
CREATE UNIQUE INDEX "one_company" ON "Application" ("userId",lower(trim(regexp_replace(company,'[[:space:]]+',' ','g'))));
CREATE INDEX "Email_applicationId_receivedAt_idx" ON "Email"("applicationId","receivedAt");
UPDATE "Email" SET "processingStatus"='PENDING',"processingMessage"='Ready for campus reanalysis',"processedAt"=NULL,extraction=NULL
 WHERE "processingStatus" IN ('IGNORED','REVIEW_REQUIRED') AND "applicationId" IS NULL;
UPDATE "GmailConnection" SET "syncPageToken"=NULL,"syncQuery"=NULL;
COMMIT;
