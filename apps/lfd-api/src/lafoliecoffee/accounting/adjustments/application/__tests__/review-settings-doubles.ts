import { AccountingSettingsLock } from "../../domain/ports/accounting-settings.lock.js";
import {
  AdjustmentFourEyesReader,
  type AdjustmentFourEyesWrite,
  type AdjustmentFourEyesWriter,
} from "../../domain/ports/adjustment-four-eyes.store.js";
import type { AdjustmentFourEyes } from "../../domain/services/review-safeguards.js";

/** La validation à quatre yeux en mémoire ; `null` : la ligne est absente (allumée). */
export class MemoryFourEyes extends AdjustmentFourEyesReader implements AdjustmentFourEyesWriter {
  setting: AdjustmentFourEyes | null = null;
  readonly writes: AdjustmentFourEyesWrite[] = [];

  read(): Promise<AdjustmentFourEyes | null> {
    return Promise.resolve(this.setting);
  }

  write(setting: AdjustmentFourEyesWrite): Promise<void> {
    this.writes.push(setting);
    this.setting = { enabled: setting.enabled };
    return Promise.resolve();
  }
}

/** Le verrou des réglages : il compte ses prises, pour vérifier qu'il précède la lecture. */
export class CountingSettingsLock extends AccountingSettingsLock {
  held = 0;

  hold(): Promise<void> {
    this.held += 1;
    return Promise.resolve();
  }
}
