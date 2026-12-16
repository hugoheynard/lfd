import type { CountCadence } from "../entities/count-cadence.js";

/** Le port des fréquences ; jamais réglées, elles valent celles d'origine. */
export abstract class CountCadenceRepository {
  abstract load(): Promise<CountCadence>;

  abstract save(cadence: CountCadence): Promise<void>;
}
