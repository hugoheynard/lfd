import type { CounterOpeningSettings } from "../value-objects/counter-opening-settings.js";

/** Port de **lecture** : le réglage en vigueur, les deux ouverts si rien n'est posé. */
export abstract class CounterOpeningSettingsReader {
  abstract current(): Promise<CounterOpeningSettings>;
}
