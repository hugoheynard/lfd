import type { ProductionGrouping } from "@lfd/backoffice-contracts";

import { ProductionDisplaySettings } from "../../index.js";
import { ProductionDisplaySettingsReader } from "../../index.js";
import { ProductionDisplaySettingsRepository } from "../../index.js";
import { ProductionDisplaySettingsVersion } from "../../index.js";
import type { TrancheSettingsAuthor } from "../../../../day/index.js";

/** Le rangement du fournil, en mémoire : `null` tant que personne ne l'a posé. */
export class InMemoryDisplaySettings extends ProductionDisplaySettingsRepository {
  posed: ProductionDisplaySettings | null;
  readonly writes: {
    readonly showSubcategories: boolean;
    readonly grouping: ProductionGrouping;
    readonly at: Date;
    readonly author: TrancheSettingsAuthor;
  }[] = [];

  constructor(posed: ProductionDisplaySettings | null = null) {
    super();
    this.posed = posed;
  }

  /** Les sous-catégories affichées — le cas des suites qui éprouvent les intertitres. */
  static showing(): InMemoryDisplaySettings {
    return new InMemoryDisplaySettings(
      ProductionDisplaySettings.of({ showSubcategories: true, grouping: "shelf" }),
    );
  }

  save(
    settings: ProductionDisplaySettings,
    at: Date,
    author: TrancheSettingsAuthor,
  ): Promise<void> {
    this.posed = settings;
    this.writes.push({
      showSubcategories: settings.showSubcategories,
      grouping: settings.grouping,
      at,
      author,
    });
    return Promise.resolve();
  }

  /** Le port de lecture, sur la même mémoire. */
  reader(): ProductionDisplaySettingsReader {
    const store = (): ProductionDisplaySettings | null => this.posed;
    return new (class extends ProductionDisplaySettingsReader {
      current(): Promise<ProductionDisplaySettings | null> {
        return Promise.resolve(store());
      }
    })();
  }
}

/** Le numéro du réglage, qu'une suite fait monter à la main. */
export class SettableDisplaySettingsVersion extends ProductionDisplaySettingsVersion {
  version = 0;

  versionOf(): Promise<number> {
    return Promise.resolve(this.version);
  }
}
