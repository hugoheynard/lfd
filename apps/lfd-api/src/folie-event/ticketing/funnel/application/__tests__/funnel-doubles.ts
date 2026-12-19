import type { FunnelPassage } from "../../domain/funnel-step.js";
import { FunnelTally } from "../../domain/ports/funnel-tally.js";

/** Le compteur doublé : il garde chaque passage, dans l'ordre. */
export class RecordingFunnelTally extends FunnelTally {
  readonly passages: FunnelPassage[] = [];

  count(passages: readonly FunnelPassage[]): Promise<void> {
    this.passages.push(...passages);
    return Promise.resolve();
  }

  /** Les étapes comptées, dans l'ordre, sous la forme `étape@séance`. */
  steps(): readonly string[] {
    return this.passages.map(({ step, sessionId }) => `${step}@${sessionId}`);
  }
}
