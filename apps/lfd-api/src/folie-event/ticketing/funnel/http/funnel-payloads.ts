import { z } from "zod";

import { SCREEN_FUNNEL_STEPS } from "../domain/funnel-step.js";
import type { ScreenStep } from "../application/record-screen-steps.js";

/** Ce qu'un écran regroupe en un appel, au plus : il envoie par paquets. */
const MAX_STEPS_PER_CALL = 20;

/** La forme seulement : une séance inconnue ou fermée se tait au handler. */
export const screenStepsSchema = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        sessionId: z.string().min(1).max(64),
        step: z.enum(SCREEN_FUNNEL_STEPS),
      }),
    )
    .min(1)
    .max(MAX_STEPS_PER_CALL),
}) satisfies z.ZodType<{ readonly steps: readonly ScreenStep[] }>;

export type ScreenStepsPayload = z.infer<typeof screenStepsSchema>;
