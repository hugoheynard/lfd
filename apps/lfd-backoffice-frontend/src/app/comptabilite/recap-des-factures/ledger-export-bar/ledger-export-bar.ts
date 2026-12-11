import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LEDGER_EXPORT_MISSING_CODES } from '@lfd/backoffice-contracts';
import type { LegalEntityView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { blobRefusalCode, blobRefusalMessage } from '../../../shared/download/blob-refusal';
import { saveBlob } from '../../../shared/download/save-blob';
import { periodLabel } from '../../issued-invoice-format';
import { IssuedInvoicesService } from '../../issued-invoices.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { shiftMonth } from '../recap-wording';

/** Les mois proposés, en remontant depuis le mois en cours. */
export const LEDGER_EXPORT_MONTHS = 24;

/**
 * **Export comptable du mois** : le fichier VE3 d'une entité émettrice pour
 * un mois, que le cabinet importe. Le mois proposé d'abord est le mois
 * précédent — celui qu'on clôt. Le refus du serveur (une pièce au taux de TVA
 * inconnu, nommée) s'affiche tel quel au personnel : c'est lui qui dit quoi
 * corriger.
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
  ],
  templateUrl: './ledger-export-bar.html',
  styleUrl: './ledger-export-bar.scss',
})
export class LedgerExportBar {
  private readonly invoices = inject(IssuedInvoicesService);
  private readonly legalEntities = inject(LegalEntitiesService);

  private readonly currentMonth = new Date().toISOString().slice(0, 7);

  protected readonly entities = signal<readonly LegalEntityView[]>([]);
  protected readonly entitiesError = signal<string | null>(null);
  protected readonly entityId = signal<string | null>(null);
  protected readonly month = signal(shiftMonth(this.currentMonth, -1));
  protected readonly busy = signal(false);
  protected readonly exportError = signal<string | null>(null);
  /** Le refus vient de clients sans code : on y mène. */
  protected readonly codesMissing = signal(false);

  protected readonly entityOptions = computed(() =>
    this.entities().map((entity) => ({ value: entity.id, label: entity.name })),
  );
  protected readonly monthOptions = Array.from({ length: LEDGER_EXPORT_MONTHS }, (_, index) => {
    const month = shiftMonth(this.currentMonth, -index);
    return { value: month, label: periodLabel(month) };
  });
  protected readonly canExport = computed(() => this.entityId() !== null && !this.busy());

  constructor() {
    void this.loadEntities();
  }

  protected async loadEntities(): Promise<void> {
    this.entitiesError.set(null);
    try {
      const entities = await this.legalEntities.list();
      this.entities.set(entities);
      if (entities.length === 1) this.entityId.set(entities[0]?.id ?? null);
    } catch (error) {
      this.entitiesError.set(httpErrorMessage(error, 'Les entités émettrices sont illisibles.'));
    }
  }

  protected chooseEntity(id: string | null): void {
    this.entityId.set(id);
    this.exportError.set(null);
  }

  protected chooseMonth(month: string): void {
    this.month.set(month);
    this.exportError.set(null);
  }

  protected async download(): Promise<void> {
    const entityId = this.entityId();
    if (entityId === null || this.busy()) return;
    const month = this.month();
    this.busy.set(true);
    this.exportError.set(null);
    try {
      const file = await this.invoices.ledgerExport(entityId, month);
      saveBlob(file.blob, file.fileName ?? `VE3-${month}.csv`);
    } catch (error) {
      const [code, message] = await Promise.all([
        blobRefusalCode(error),
        blobRefusalMessage(error),
      ]);
      this.codesMissing.set(code === LEDGER_EXPORT_MISSING_CODES);
      this.exportError.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}
