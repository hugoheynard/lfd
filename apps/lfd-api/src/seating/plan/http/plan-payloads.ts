import type {
  AddSeatingSpacePayload,
  CarrySeatingPlanPayload,
  DecideSeatingPartyRequestPayload,
  DetachSeatingBookingPayload,
  FormSeatingPartyPayload,
  LayOutSeatingSpacePayload,
  LockSeatingPartyPayload,
  MoveSeatingGuestPayload,
  MoveSeatingSpacePayload,
  OpenSeatingPlanPayload,
  PlaceSeatingBookingsPayload,
  ReleaseSeatingBookingsPayload,
  SeatingPlanSettingsPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
const id = z.string().min(1);
const refs = z.array(id).min(1);

export const openPlanSchema = z.strictObject({
  roomId: id.nullable(),
  setupId: id.nullable(),
  widthCm: z.number(),
  lengthCm: z.number(),
  seatedCategoryIds: z.array(id),
}) satisfies z.ZodType<OpenSeatingPlanPayload>;
export type OpenPlanBody = z.infer<typeof openPlanSchema>;

export const addSpaceSchema = z.strictObject({
  roomId: id,
  setupId: id.nullable(),
  xCm: z.number(),
  yCm: z.number(),
}) satisfies z.ZodType<AddSeatingSpacePayload>;
export type AddSpaceBody = z.infer<typeof addSpaceSchema>;

export const moveSpaceSchema = z.strictObject({
  xCm: z.number(),
  yCm: z.number(),
}) satisfies z.ZodType<MoveSeatingSpacePayload>;
export type MoveSpaceBody = z.infer<typeof moveSpaceSchema>;

export const layOutSpaceSchema = z.strictObject({
  setupId: id.nullable(),
}) satisfies z.ZodType<LayOutSeatingSpacePayload>;
export type LayOutSpaceBody = z.infer<typeof layOutSpaceSchema>;

export const planSettingsSchema = z.strictObject({
  seatedCategoryIds: z.array(id),
  servesMeal: z.boolean(),
  guestDeadlineHours: z.number(),
}) satisfies z.ZodType<SeatingPlanSettingsPayload>;
export type PlanSettingsBody = z.infer<typeof planSettingsSchema>;

export const placeBookingsSchema = z.strictObject({
  bookingRefs: refs,
  tableIds: refs,
  sectionNumber: z.number().int().min(1).nullable(),
}) satisfies z.ZodType<PlaceSeatingBookingsPayload>;
export type PlaceBookingsBody = z.infer<typeof placeBookingsSchema>;

export const moveGuestSchema = z.strictObject({
  guestRef: id,
  tableId: id,
  seatNumber: z.number().nullable(),
}) satisfies z.ZodType<MoveSeatingGuestPayload>;
export type MoveGuestBody = z.infer<typeof moveGuestSchema>;

export const releaseBookingsSchema = z.strictObject({
  bookingRefs: refs,
}) satisfies z.ZodType<ReleaseSeatingBookingsPayload>;
export type ReleaseBookingsBody = z.infer<typeof releaseBookingsSchema>;

export const formPartySchema = z.strictObject({
  bookingRefs: refs,
}) satisfies z.ZodType<FormSeatingPartyPayload>;
export type FormPartyBody = z.infer<typeof formPartySchema>;

export const lockPartySchema = z.strictObject({
  locked: z.boolean(),
}) satisfies z.ZodType<LockSeatingPartyPayload>;
export type LockPartyBody = z.infer<typeof lockPartySchema>;

export const detachBookingSchema = z.strictObject({
  bookingRef: id,
}) satisfies z.ZodType<DetachSeatingBookingPayload>;
export type DetachBookingBody = z.infer<typeof detachBookingSchema>;

export const carryPlanSchema = z.strictObject({
  source: z.strictObject({ type: id, id }),
}) satisfies z.ZodType<CarrySeatingPlanPayload>;
export type CarryPlanBody = z.infer<typeof carryPlanSchema>;

export const decidePartyRequestSchema = z.strictObject({
  accepted: z.boolean(),
}) satisfies z.ZodType<DecideSeatingPartyRequestPayload>;
export type DecidePartyRequestBody = z.infer<typeof decidePartyRequestSchema>;
