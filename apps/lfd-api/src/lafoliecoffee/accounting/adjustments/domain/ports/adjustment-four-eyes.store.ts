import type { AdjustmentFourEyes } from "../services/review-safeguards.js";

/** Ce qu'on écrit du réglage : son état, et qui l'a posé quand. */
export interface AdjustmentFourEyesWrite extends AdjustmentFourEyes {
  readonly changedAt: Date;
  readonly changedByStaffId: string;
}

/**
 * **« Validation à quatre yeux »**, en lecture — un réglage d'une ligne : les
 * gestes d'argent le lisent pour savoir s'ils proposent ou appliquent.
 */
export abstract class AdjustmentFourEyesReader {
  /** `null` : la ligne est absente — allumé (`fourEyesIsOn`). */
  abstract read(): Promise<AdjustmentFourEyes | null>;
}

/** Le même réglage, en écriture — le geste de la comptabilité. */
export abstract class AdjustmentFourEyesWriter {
  abstract write(setting: AdjustmentFourEyesWrite): Promise<void>;
}
