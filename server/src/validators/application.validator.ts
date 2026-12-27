import { ApplicationStatus } from "@prisma/client";
import { z } from "zod";

export const statusSchema = z.enum(ApplicationStatus);

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const jobUrlSchema = z.string().trim().max(2048)
  .url()
  .refine(value => /^https?:\/\//i.test(value), "Use an HTTP or HTTPS URL")
  .nullable().optional();
const appliedAtSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform(value => new Date(value));

export const createApplicationSchema = z.strictObject({
  company: z.string().trim().min(1).max(200),
  role: z.string().trim().min(1).max(200).default("Campus recruitment"),
  location: optionalText(200),
  jobUrl: jobUrlSchema,
  notes: optionalText(10000),
  appliedAt: appliedAtSchema.optional(),
  status: statusSchema.optional(),
});

export const updateApplicationSchema = createApplicationSchema
  .omit({ status: true }).extend({role:z.string().trim().min(1).max(200)}).partial()
  .refine(data => Object.keys(data).length > 0, "Provide at least one field to update");

export const updateStatusSchema = z.strictObject({ status: statusSchema, repeat:z.boolean().optional() });

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
