import type { PointageHold } from "../services/pointage-hold.js";

/** Ce qu'on écrit du réglage : son état, et qui l'a posé quand. */
export interface PointageHoldWrite extends PointageHold {
  readonly updatedAt: Date;
  readonly updatedByStaffId: string;
}

/**
 * **« Le pointage retient la facture »**, en lecture — un réglage d'une ligne,
 * sans transition : un CRUD honnête (CLAUDE.md, § 3.1).
 */
export abstract class PointageHoldReader {
  /** `null` : la ligne est absente — rien n'est retenu. */
  abstract read(): Promise<PointageHold | null>;
}

/** Le même réglage, en écriture — le geste de la comptabilité. */
export abstract class PointageHoldWriter {
  abstract write(hold: PointageHoldWrite): Promise<void>;
}
