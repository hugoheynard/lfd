import { CounterOpeningSettingsReader } from "../../../domain/ports/counter-opening-settings.reader.js";
import {
  DEFAULT_COUNTER_OPENING_SETTINGS,
  type CounterOpeningSettings,
} from "../../../domain/value-objects/counter-opening-settings.js";

/** Le réglage des ouvertures, posé par le test ; les deux ouverts par défaut. */
export class FixedOpeningSettings extends CounterOpeningSettingsReader {
  constructor(private readonly settings: Partial<CounterOpeningSettings> = {}) {
    super();
  }
  current(): Promise<CounterOpeningSettings> {
    return Promise.resolve({ ...DEFAULT_COUNTER_OPENING_SETTINGS, ...this.settings });
  }
}
