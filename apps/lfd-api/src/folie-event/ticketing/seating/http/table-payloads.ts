import type {
  AnswerFolieEventAllergiesPayload,
  CelebrateFolieEventPayload,
  JoinFolieEventPartyPayload,
  NameFolieEventGuestPayload,
  NameMyselfPayload,
} from "@lfd/folie-event-contracts";
import { z } from "zod";

/** La forme seulement, et des bornes larges : les refus de fond sont au domaine, dans ses mots. */
const MAX_TEXT = 1_000;
const MAX_CHOICES = 200;
const text = z.string().max(MAX_TEXT);
const id = z.string().min(1).max(MAX_TEXT);

export const joinPartySchema = z.strictObject({
  code: text,
}) satisfies z.ZodType<JoinFolieEventPartyPayload>;
export type JoinPartyBody = z.infer<typeof joinPartySchema>;

export const celebrateSchema = z.strictObject({
  kind: z.enum(["birthday", "wedding", "other"]),
  note: text,
  ticketId: id.nullable(),
  surprise: z.boolean(),
}) satisfies z.ZodType<CelebrateFolieEventPayload>;
export type CelebrateBody = z.infer<typeof celebrateSchema>;

export const nameGuestSchema = z.strictObject({
  name: text.nullable(),
  email: text.nullable(),
  samePerson: z.boolean(),
}) satisfies z.ZodType<NameFolieEventGuestPayload>;
export type NameGuestBody = z.infer<typeof nameGuestSchema>;

export const nameMyselfSchema = z.strictObject({
  name: text,
}) satisfies z.ZodType<NameMyselfPayload>;
export type NameMyselfBody = z.infer<typeof nameMyselfSchema>;

export const answerAllergiesSchema = z.strictObject({
  answer: z.enum(["none", "declared"]),
  choices: z
    .array(z.strictObject({ kind: z.enum(["category", "entry"]), key: id }))
    .max(MAX_CHOICES),
  note: text,
  consentGiven: z.literal(true),
  consentVersion: id,
}) satisfies z.ZodType<AnswerFolieEventAllergiesPayload>;
export type AnswerAllergiesBody = z.infer<typeof answerAllergiesSchema>;
