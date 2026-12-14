import type { TrancheThreshold } from "../../../day/index.js";
import type { DossierTranches } from "../services/dossier-deadlines-reading.service.js";

/**
 * Les tranches de la fiche d'atelier, doublées : celles qu'on pose (et leurs
 * noms en mode vagues), ou `null` — la lecture en panne, le dossier part sans
 * calendrier.
 */
export class FixedTrancheReading {
  constructor(
    private readonly tranches: ReadonlyMap<string, readonly TrancheThreshold[]> | null = new Map(),
    private readonly labels: Readonly<Record<string, string>> = {},
  ) {}

  read(): Promise<DossierTranches | null> {
    return Promise.resolve(
      this.tranches === null ? null : { bySku: this.tranches, labels: this.labels },
    );
  }
}
