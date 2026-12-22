import { inject, Injectable, signal } from '@angular/core';

import type { PackingShortfallBody } from '@lfd/backoffice-contracts';
import type { PackingSheet } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';

import { PackingService } from '../packing.service';
import { serverMessageOf } from '../server-message';
import { carriesOptions, needsAnswer } from './missing-options/missing-options';
import { PackingDayReader } from './packing-day.reader';
import {
  PackingMissingOptionsDialog,
  type PackingMissingOptionsDialogData,
} from './packing-missing-options-dialog/packing-missing-options-dialog';

/**
 * **« Il manque »** au poste de colisage (lot E6a,
 * plan E6 (`documentation/commandes/bon-de-livraison.md`) § 3) — l'envoi, son
 * état et son refus.
 *
 * Fourni par l'écran (`providers` de `Colisage`), comme {@link PackingGestures}.
 * Un geste à part plutôt qu'une méthode de plus là-bas : il n'a rien en commun
 * avec « Déclarer prête » que la relecture d'après écriture.
 */
@Injectable()
export class PackingShortfallGesture {
  private readonly api = inject(PackingService);
  private readonly day = inject(PackingDayReader);
  private readonly panels = inject(FoldPanelHostService);

  private readonly sending = signal(false);
  /** Un signalement en vol, relecture comprise — le bouton se désarme. */
  readonly reporting = this.sending.asReadonly();

  private readonly refused = signal<string | null>(null);
  /** Le signalement vient d'être refusé — la raison du serveur, telle quelle. */
  readonly failed = this.refused.asReadonly();

  /** Oublie le refus — quand on ouvre une autre commande. */
  forget(): void {
    this.refused.set(null);
  }

  /**
   * « Manque des produits » : signale tout de suite, ou demande d'abord les
   * options de ce qui manque quand personne d'autre ne peut les deviner.
   */
  async ask(sheet: PackingSheet): Promise<void> {
    const lines = sheet.lines
      .map((line) => ({ ...line, packed: line.allocated ?? (line.packed ? line.quantity : 0) }))
      .filter(carriesOptions);
    if (!lines.some(needsAnswer)) {
      await this.report(sheet);
      return;
    }
    this.refused.set(null);
    this.panels.open<PackingMissingOptionsDialogData>(PackingMissingOptionsDialog, {
      data: {
        lines,
        busy: this.reporting,
        refusal: this.failed,
        submit: (body) => this.report(sheet, body),
      },
    });
  }

  /** Signale le manque, puis relit. Rend `true` si le serveur l'a accepté. */
  async report(sheet: PackingSheet, body: PackingShortfallBody = {}): Promise<boolean> {
    if (!sheet.canReportShortfall || this.sending()) {
      return false;
    }
    this.sending.set(true);
    this.refused.set(null);
    try {
      await this.api.reportShortfall(this.day.date(), sheet.orderId, body);
    } catch (error) {
      this.refused.set(serverMessageOf(error));
      this.sending.set(false);
      return false;
    }
    await this.day.rereadAfterWrite();
    this.sending.set(false);
    return true;
  }
}
