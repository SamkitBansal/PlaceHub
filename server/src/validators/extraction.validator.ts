import { z } from "zod";
import { ApplicationStatus, EventType } from "@prisma/client";

const text = z.string().min(1).max(200);
const evidence = z.string().min(1).max(500);
export const extractionSchema = z.strictObject({
    relevant: z.boolean(),
    company: text.nullable(),
    role: text.nullable(),
    status: z.enum(ApplicationStatus).nullable(),
    statusEvidence: evidence.nullable(),
    events: z.array(z.strictObject({
        type: z.enum(EventType),
        dateText: z.string().min(1).max(120),
        evidence
    })).max(5)
});
export type Extraction = z.infer<typeof extractionSchema>;
