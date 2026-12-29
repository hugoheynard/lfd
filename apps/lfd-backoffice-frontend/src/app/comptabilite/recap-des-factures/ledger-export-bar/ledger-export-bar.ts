import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LEDGER_EXPORT_MISSING_CODES,
  LEDGER_EXPORT_STOPPING_REASONS,
  type LedgerExportFileView,
  type LedgerExportsView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { blobRefusalMessage } from '../../../shared/download/blob-refusal';
import { saveBlob } from '../../../shared/download/save-blob';
import { GestureIntents } from '../../../shared/gesture-intents';
import { day, euros } from '../../invoice-dossier-format';
import { LedgerExportsService } from '../../ledger-exports.service';
import { LedgerExportHistory } from './ledger-export-history/ledger-export-history';

/** Les pièces retenues par une même raison, dites une fois. */
interface BlockedGroup {
  readonly message: string;
  readonly numbers: string;
}

/**
 * **Export comptable** : un clic génère le fichier des pièces jamais parties et
 * le télécharge ; « Fichiers générés » les garde tous. Aucune confirmation ni
 * annulation (Hugo, 2026-12-17). Un code comptable manquant arrête tout : il se
 * crée d'abord (Hugo, 2026-12-21). Le premier fichier d'une société s'arrête à la
 * pièce choisie : il dit ce que le cabinet a déjà.
 */
@Component({
  selector: 'app-ledger-export-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldListboxComponent,
    LedgerExportHistory,
  ],
  templateUrl: './ledger-export-bar.html',
  styleUrl: './ledger-export-bar.scss',
})
export class LedgerExportBar {
  /** Un fichier vient d'être généré. */
  readonly generated = output();

  private readonly api = inject(LedgerExportsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly view = signal<LedgerExportsView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly exportError = signal<string | null>(null);
  protected readonly historyOpen = signal(false);
  protected readonly busy = signal(false);
  /** Le fichier de l'historique en cours de téléchargement. */
  protected readonly downloading = signal<string | null>(null);
  private readonly chosenEntity = signal<string | null>(null);
  protected readonly upTo = signal<string | null>(null);

  protected readonly canWrite = computed(() => this.permissions.can('company_finance:write'));
  protected readonly files = computed(() => this.view()?.files ?? []);
  protected readonly entityOptions = computed(() =>
    (this.view()?.entities ?? []).map(({ legalEntityId, name }) => ({
      value: legalEntityId,
      label: name,
    })),
  );
  /** La société choisie ; la seule qu'il y ait sinon. */
  protected readonly entity = computed(() => {
    const entities = this.view()?.entities ?? [];
    if (entities.length === 1) return entities[0] ?? null;
    return entities.find((entity) => entity.legalEntityId === this.chosenEntity()) ?? null;
  });
  protected readonly startOptions = computed(() =>
    (this.entity()?.startChoices ?? []).map((number) => ({ value: number, label: number })),
  );
  protected readonly needsStart = computed(() => this.startOptions().length > 0);

  protected readonly status = computed((): string | null => {
    const entity = this.entity();
    if (entity === null) {
      const view = this.view();
      if (view === null) return null;
      if (view.entities.length === 0) return 'Aucune facture émise.';
      return view.entities
        .map(({ name, readyCount }) => `${name} : ${piecesToExport(readyCount)}`)
        .join(' · ');
    }
    return piecesToExport(entity.readyCount);
  });

  protected readonly blocked = computed((): readonly BlockedGroup[] => {
    const numbers = new Map<string, string[]>();
    for (const { message, number } of this.entity()?.blocked ?? []) {
      numbers.set(message, [...(numbers.get(message) ?? []), number]);
    }
    return [...numbers].map(([message, group]) => ({ message, numbers: group.join(', ') }));
  });
  /** Les factures à des particuliers hors export ; de toutes les sociétés tant qu'aucune n'est choisie. */
  protected readonly setAside = computed((): string | null => {
    const entity = this.entity();
    const entities = entity === null ? (this.view()?.entities ?? []) : [entity];
    const count = entities.reduce((sum, each) => sum + (each.retailInvoicesSetAside ?? 0), 0);
    if (count === 0) return null;
    return count === 1
      ? '1 facture (ou avoir) à un particulier est écartée : sa vente est déjà dans l’export.'
      : `${String(count)} factures (avoirs compris) à des particuliers sont écartées : leurs ventes sont déjà dans l’export.`;
  });
  /** Les factures libres tenues hors circuits par choix : dites, pour qu'aucune ne se perde. */
  protected readonly outside = computed(() => {
    const entity = this.entity();
    const entities = entity === null ? (this.view()?.entities ?? []) : [entity];
    return entities.flatMap((each) => each.outsideLedger ?? []);
  });
  protected readonly day = day;
  protected readonly euros = euros;
  protected readonly codesMissing = computed(
    () => this.entity()?.blocked.some(({ code }) => code === LEDGER_EXPORT_MISSING_CODES) ?? false,
  );

  /**
   * Un code manque : rien ne part. Le premier fichier s'arrête à une pièce
   * choisie, peut-être avant celle-ci : le serveur en juge.
   */
  protected readonly stopped = computed(
    () =>
      !this.needsStart() &&
      (this.entity()?.blocked.some(({ code }) => LEDGER_EXPORT_STOPPING_REASONS.includes(code)) ??
        false),
  );

  protected readonly canExport = computed(
    () =>
      this.canWrite() &&
      !this.busy() &&
      !this.stopped() &&
      (this.entity()?.readyCount ?? 0) > 0 &&
      (!this.needsStart() || this.upTo() !== null),
  );

  constructor() {
    void this.load();
  }

  /** Relit ce qui reste à exporter, et les fichiers. */
  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.view.set(await this.api.list());
    } catch (error) {
      this.loadError.set(httpErrorMessage(error, 'L’export comptable est illisible.'));
    }
  }

  protected chooseEntity(id: string | null): void {
    this.chosenEntity.set(id);
    this.upTo.set(null);
    this.exportError.set(null);
  }

  protected chooseStart(number: string | null): void {
    this.upTo.set(number);
    this.exportError.set(null);
  }

  /** Génère, relit l'historique, puis télécharge : le fichier est gardé même si le téléchargement échoue. */
  protected async export(): Promise<void> {
    const entity = this.entity();
    if (entity === null || !this.canExport()) return;
    const upTo = this.needsStart() ? this.upTo() : null;
    const subject = `export:${entity.legalEntityId}:${upTo ?? ''}`;
    this.busy.set(true);
    this.exportError.set(null);
    try {
      const id = await this.api.generate(
        { legalEntityId: entity.legalEntityId, ...(upTo === null ? {} : { upTo }) },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      this.upTo.set(null);
      this.historyOpen.set(true);
      this.generated.emit();
      await this.load();
      const file = this.files().find((candidate) => candidate.id === id);
      if (file !== undefined) await this.download(file);
    } catch (error) {
      this.exportError.set(httpErrorMessage(error, 'Le fichier n’a pas pu être généré.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async download(file: LedgerExportFileView): Promise<void> {
    this.downloading.set(file.id);
    this.exportError.set(null);
    try {
      saveBlob(await this.api.file(file.id), file.fileName);
    } catch (error) {
      const reason = await blobRefusalMessage(error);
      this.exportError.set(
        `${file.fileName} n’a pas pu être téléchargé : ${reason} Il reste dans « Fichiers générés ».`,
      );
    } finally {
      this.downloading.set(null);
    }
  }
}

function piecesToExport(count: number): string {
  if (count === 0) return 'rien à exporter';
  return `${String(count)} pièce${count > 1 ? 's' : ''} à exporter`;
}
