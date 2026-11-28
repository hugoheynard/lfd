import { inject, Injectable } from '@angular/core';
import type { ProductionDossierPart } from '@lfd/contracts';

import { DossierPrintService } from '../../dossier-print.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { DOSSIER_PART_LABELS } from './dossier-print-dialog/dossier-print-dialog';

/**
 * **Le dossier entier d'une journée, en un geste** — ce que tirent
 * « Imprimer » et « Télécharger » sans passer par la fenêtre des parties.
 *
 * Après l'arrêt, c'est le dossier figé archivé, tel quel. Avant, c'est une
 * impression provisoire numérotée de TOUT (toutes les parties disponibles,
 * tous les postes, toutes les commandes) : le même tirage que la fenêtre
 * ouverte puis validée sans rien décocher, donc compté dans les impressions
 * de la journée comme elle.
 *
 * La clé d'intention est celle de la journée : un double clic ne tire pas
 * deux numéros ; elle est libérée une fois le tirage obtenu, et le suivant
 * en reçoit une neuve.
 */
@Injectable({ providedIn: 'root' })
export class DossierWhole {
  private readonly api = inject(DossierPrintService);
  private readonly intents = new GestureIntents();

  async pdf(date: string): Promise<Blob> {
    const options = await this.api.printOptions(date);
    if (options.arrested) {
      return this.api.frozenPdf(date);
    }
    const parts: readonly ProductionDossierPart[] = DOSSIER_PART_LABELS.map(
      ({ part }) => part,
    ).filter((part) => part !== 'functionSheets' || options.functionSheets.length > 0);
    const subject = `whole:${date}`;
    const id = await this.api.drawProvisional(
      date,
      { parts, groups: 'all', orders: { kind: 'all' } },
      this.intents.keyFor(subject),
    );
    this.intents.done(subject);
    return this.api.provisionalPdf(date, id);
  }
}
