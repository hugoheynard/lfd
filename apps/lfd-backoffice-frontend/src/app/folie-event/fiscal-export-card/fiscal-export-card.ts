import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieEventLedgerEntityView } from '@lfd/backoffice-contracts';
import { addDays } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { saveBlob } from '../../shared/download/save-blob';
import { LedgerService } from '../data/ledger.service';

/** Premier et dernier jour compris : une année bissextile entière. Le serveur refuse au-delà. */
const MAX_DAYS = 366;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * **L'export fiscal d'une société** : une ligne par billet, sur une période.
 * Une lecture, ouverte à qui lit le journal ; rien n'est gardé ni marqué comme
 * exporté, contrairement aux fichiers du journal.
 */
@Component({
  selector: 'app-fe-fiscal-export-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './fiscal-export-card.html',
  styleUrl: './fiscal-export-card.scss',
})
export class FiscalExportCard {
  private readonly api = inject(LedgerService);

  readonly entity = input.required<FolieEventLedgerEntityView>();

  readonly from = signal('');
  readonly to = signal('');
  protected readonly downloading = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Pourquoi la période ne peut pas partir ; `null` : elle peut. */
  readonly obstacle = computed((): string | null => {
    const from = this.from();
    const to = this.to();
    if (!DAY.test(from) || !DAY.test(to)) {
      return 'Choisissez le premier et le dernier jour.';
    }
    if (to < from) {
      return 'Le dernier jour est avant le premier.';
    }
    return to > addDays(from, MAX_DAYS - 1)
      ? `La période dépasse ${String(MAX_DAYS)} jours : téléchargez-la en plusieurs fois.`
      : null;
  });

  async download(): Promise<void> {
    if (this.obstacle() !== null || this.downloading()) {
      return;
    }
    const from = this.from();
    const to = this.to();
    this.downloading.set(true);
    this.refusal.set(null);
    try {
      const file = await this.api.fiscalExport(this.entity().legalEntityId, from, to);
      saveBlob(file, `folie-event-ventes-${from}-${to}.csv`);
    } catch (error) {
      this.refusal.set(`L’export n’a pas pu être téléchargé : ${await blobRefusalMessage(error)}`);
    } finally {
      this.downloading.set(false);
    }
  }
}
