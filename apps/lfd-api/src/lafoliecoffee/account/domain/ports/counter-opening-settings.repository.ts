import type { PosedCounterOpeningSettings } from "../value-objects/counter-opening-settings.js";

/** Port d'**écriture** : une ligne, remplacée à chaque geste. */
export abstract class CounterOpeningSettingsRepository {
  abstract put(settings: PosedCounterOpeningSettings): Promise<void>;
}
