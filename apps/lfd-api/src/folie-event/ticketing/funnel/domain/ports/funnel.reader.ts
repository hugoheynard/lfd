import type { FunnelStep } from "../funnel-step.js";

/** Un compteur : une séance, une étape, un jour de Paris. */
export interface FunnelCount {
  readonly sessionId: string;
  readonly step: FunnelStep;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  readonly count: number;
}

/** **Le parcours d'un événement**, en lecture, dans le mur de sa société. */
export abstract class FunnelReader {
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<readonly FunnelCount[]>;
}
