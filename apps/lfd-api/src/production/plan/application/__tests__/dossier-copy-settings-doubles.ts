import type {
  DossierCopyCounts,
  DossierCopySettings,
} from "../../domain/entities/dossier-copy-settings.js";
import { DossierCopySettingsReader } from "../../domain/ports/dossier-copy-settings.reader.js";
import {
  type DossierCopySettingsAuthor,
  DossierCopySettingsRepository,
} from "../../domain/ports/dossier-copy-settings.repository.js";

/** Les exemplaires de la maison, tels qu'un test les pose ; `null` : jamais réglés. */
export class FixedDossierCopySettings extends DossierCopySettingsReader {
  constructor(private readonly settings: DossierCopySettings | null = null) {
    super();
  }

  current(): Promise<DossierCopySettings | null> {
    return Promise.resolve(this.settings);
  }
}

/** Une écriture du réglage, telle que le test la relit. */
export interface DossierCopiesWrite {
  readonly copies: DossierCopyCounts;
  readonly at: Date;
  readonly author: DossierCopySettingsAuthor;
}

/** Le réglage en mémoire : il garde ses écritures et se relit par `reader()`. */
export class InMemoryDossierCopySettings extends DossierCopySettingsRepository {
  readonly writes: DossierCopiesWrite[] = [];

  constructor(private posed: DossierCopySettings | null = null) {
    super();
  }

  save(settings: DossierCopySettings, at: Date, author: DossierCopySettingsAuthor): Promise<void> {
    this.posed = settings;
    this.writes.push({ copies: settings.copies, at, author });
    return Promise.resolve();
  }

  reader(): DossierCopySettingsReader {
    return {
      current: () => Promise.resolve(this.posed),
    };
  }
}
