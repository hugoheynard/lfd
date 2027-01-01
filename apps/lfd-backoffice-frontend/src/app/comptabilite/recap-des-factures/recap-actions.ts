import {
  afterNextRender,
  computed,
  DOCUMENT,
  inject,
  Injectable,
  Injector,
  signal,
} from '@angular/core';
import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { IssuedInvoicesService } from '../issued-invoices.service';
import {
  type DeclareUnpaidData,
  DeclareUnpaidDialog,
} from './declare-unpaid-dialog/declare-unpaid-dialog';
import {
  type RecapDetailAction,
  type RecapDetailData,
  RecapDetailSheet,
} from './recap-detail-sheet/recap-detail-sheet';
import { archiveFileName } from './recap-filters';
import { gestureOutcome, type SettlementGesture } from './recap-gestures';
import { RecapHistoryPanel } from './recap-history-panel/recap-history-panel';
import { RECAP_NARROW } from './recap-mobile';
import { RecapMonths } from './recap-months';

/** Le sujet du geste « télécharger » : une pièce, ou une sélection. */
const downloadSubject = (ids: readonly string[]): string => `download:${[...ids].sort().join(',')}`;

/**
 * **Ce qu'on fait d'une pièce du récap** : la télécharger, lire son
 * historique, déclarer son règlement. Chaque geste qui écrit relit ensuite les
 * mois touchés : l'écran montre ce que le serveur en dit.
 */
@Injectable()
export class RecapActions {
  private readonly months = inject(RecapMonths);
  private readonly api = inject(IssuedInvoicesService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  /** Sous 900 px : les panneaux s'ouvrent en bas. */
  readonly narrow = narrowViewport(RECAP_NARROW);
  /** Déclarer un règlement écrit au registre. */
  readonly canDeclare = computed(() => this.permissions.can('b2b_accounting:write'));
  /** Le geste en vol : un id de pièce, `zip`, ou `null`. */
  readonly busy = signal<string | null>(null);

  async download(row: InvoiceRecapRowView): Promise<void> {
    this.busy.set(row.invoiceId);
    try {
      saveBlob(await this.api.document(row.invoiceId), row.fileName);
      await this.record([row.invoiceId]);
      this.notify.success(`${row.fileName} téléchargé`);
    } catch (error) {
      this.notify.error(error, `Le PDF de ${row.number} n’a pas pu être téléchargé.`);
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * Un zip `factures-AAMM.zip` par mois de la sélection : les noms de PDF sont
   * numérotés dans leur mois. Rend `true` si tous sont partis ; la sélection
   * reste sinon, pour réessayer.
   */
  async downloadSelection(selected: ReadonlySet<string>): Promise<boolean> {
    const byMonth = new Map<string, string[]>();
    for (const id of selected) {
      const month = this.months.monthOf().get(id);
      if (month === undefined) continue;
      byMonth.set(month, [...(byMonth.get(month) ?? []), id]);
    }
    const saved: string[] = [];
    let complete = false;
    this.busy.set('zip');
    try {
      for (const [month, ids] of byMonth) {
        saveBlob(await this.api.recapArchive(month, ids), archiveFileName(month));
        saved.push(...ids);
      }
      complete = true;
    } catch (error) {
      this.notify.error(error, 'Le zip des factures cochées n’a pas pu être préparé.');
    } finally {
      try {
        if (saved.length > 0) {
          await this.record(saved);
          this.notify.success(
            saved.length === 1
              ? '1 PDF téléchargé, inscrit à l’historique'
              : `${String(saved.length)} PDF téléchargés, inscrit à l’historique`,
          );
        }
      } catch (error) {
        this.notify.error(error, 'Le téléchargement n’a pas pu être inscrit à l’historique.');
      }
      this.busy.set(null);
    }
    return complete;
  }

  /**
   * La pièce dans un panneau bas ; renoncer à la déclarer impayée y ramène. Le
   * focus revient à la carte une fois le dernier panneau fermé : chacun ne sait
   * le rendre qu'au précédent, qui n'existe plus.
   */
  async openDetail(row: InvoiceRecapRowView): Promise<void> {
    const card = this.document.activeElement;
    await this.detail(row);
    afterNextRender(
      () => {
        const lost = this.document.activeElement === this.document.body;
        if (lost && card instanceof HTMLElement) card.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private async detail(row: InvoiceRecapRowView): Promise<void> {
    const data: RecapDetailData = { row, canDeclare: this.canDeclare() };
    const action = await this.panels.open<RecapDetailData, RecapDetailAction>(RecapDetailSheet, {
      data,
    }).closed;
    switch (action) {
      case undefined:
        return;
      case 'download':
        return this.download(row);
      case 'history':
        return this.showHistory(row);
      case 'unpaid':
        if (!(await this.declareUnpaid(row))) await this.detail(row);
        return;
      default:
        return this.settle(row, action);
    }
  }

  async showHistory(row: InvoiceRecapRowView): Promise<void> {
    await this.panels.open(RecapHistoryPanel, { data: { row } }).closed;
  }

  /** « Impayée » passe par une confirmation et son motif ; les deux autres gestes partent aussitôt. */
  async settle(row: InvoiceRecapRowView, gesture: SettlementGesture): Promise<void> {
    if (gesture === 'unpaid') {
      await this.declareUnpaid(row);
      return;
    }
    // Le bouton reste actif pendant le geste : c'est ici qu'un second clic s'arrête.
    if (this.busy() !== null) return;
    const subject = `declare:${row.invoiceId}:${gesture}`;
    this.busy.set(row.invoiceId);
    try {
      await this.api.declarePayment(
        row.invoiceId,
        { state: gesture },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
      await this.months.reloadMonthsOf([row.invoiceId]);
      this.notify.success(gestureOutcome(gesture, row.number, this.months.rowOf(row.invoiceId)));
    } catch (error) {
      this.notify.error(error, `Le règlement de ${row.number} n’a pas pu être déclaré.`);
    } finally {
      this.busy.set(null);
    }
  }

  /** Rend `true` si la pièce a été déclarée, `false` si la personne y a renoncé. */
  private async declareUnpaid(row: InvoiceRecapRowView): Promise<boolean> {
    const touch = this.narrow();
    const declared = await this.panels.open<DeclareUnpaidData, boolean>(DeclareUnpaidDialog, {
      side: touch ? 'bottom' : 'center',
      data: { row, touch },
    }).closed;
    if (declared !== true) return false;
    this.notify.success(`${row.number} déclarée impayée, inscrit à l’historique`);
    try {
      await this.months.reloadMonthsOf([row.invoiceId]);
    } catch (error) {
      this.notify.error(error, 'La liste n’a pas pu être relue. Rechargez la page.');
    }
    return true;
  }

  /** Le téléchargement a eu lieu : on l'inscrit, puis on relit ses mois pour montrer « par X le … ». */
  private async record(ids: readonly string[]): Promise<void> {
    const subject = downloadSubject(ids);
    await this.api.recordDownloads(ids, this.intents.keyFor(subject));
    this.intents.done(subject);
    await this.months.reloadMonthsOf(ids);
  }
}
