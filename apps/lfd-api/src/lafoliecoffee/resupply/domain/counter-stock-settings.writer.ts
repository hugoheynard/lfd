import type { CounterStockSetting } from "./counter-stock-setting.js";

/**
 * Ce qu'un geste pose. `publicOnlineWithoutStock` à `undefined` : l'écran ne
 * l'a pas envoyé, le réglage en base ne bouge pas.
 */
export type CounterStockSettingWrite = Omit<CounterStockSetting, "publicOnlineWithoutStock"> & {
  readonly publicOnlineWithoutStock?: boolean | undefined;
};

/** Port d'**écriture** du réglage d'un point : pose la ligne, ou la réécrit. */
export abstract class CounterStockSettingsWriter {
  abstract put(setting: CounterStockSettingWrite): Promise<void>;
}
