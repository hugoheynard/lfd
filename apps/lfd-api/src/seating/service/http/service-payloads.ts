import type {
  RecordSeatingAllergiesPayload,
  RecordSeatingCelebrationPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
export const recordAllergiesSchema = z.strictObject({
  answer: z.enum(["none", "declared"]),
  choices: z.array(z.strictObject({ kind: z.enum(["category", "entry"]), key: z.string().min(1) })),
  note: z.string(),
  consentGiven: z.literal(true),
  consentVersion: z.string().min(1),
}) satisfies z.ZodType<RecordSeatingAllergiesPayload>;
export type RecordAllergiesBody = z.infer<typeof recordAllergiesSchema>;

export const recordCelebrationSchema = z.strictObject({
  kind: z.enum(["birthday", "wedding", "other"]),
  note: z.string(),
  guestRef: z.string().min(1).nullable(),
  surprise: z.boolean(),
}) satisfies z.ZodType<RecordSeatingCelebrationPayload>;
export type RecordCelebrationBody = z.infer<typeof recordCelebrationSchema>;
