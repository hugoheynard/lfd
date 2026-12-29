import { Component, computed, input } from '@angular/core';
import type { EventSupplyDraftView, EventSupplyLeftOutView } from '@lfd/backoffice-contracts';
import { FoldCalloutComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

import { supplyPlanLabel } from '../event-supply-draft';
import { EventSupplyLeftOut } from '../event-supply-left-out/event-supply-left-out';

/**
 * **Le bon d'où part la commande**, en tête de la saisie : l'événement,
 * l'organisateur, la remise prévue, les précisions des lignes, ce qui se transmet
 * à la main — et ce qui empêche de commander, quand le serveur le dit.
 */
@Component({
  selector: 'app-event-supply-summary',
  imports: [FoldCalloutComponent, FoldCardComponent, FoldElementTitleComponent, EventSupplyLeftOut],
  templateUrl: './event-supply-summary.html',
  styleUrl: './event-supply-summary.scss',
})
export class EventSupplySummary {
  readonly draft = input.required<EventSupplyDraftView>();
  readonly leftOut = input.required<readonly EventSupplyLeftOutView[]>();

  protected readonly title = computed(() => {
    const { eventName, number, version } = this.draft();
    return `${eventName} · bon ${number}, version ${String(version)}`;
  });
  protected readonly organizer = computed(() => {
    const name = this.draft().organizerName;
    return name === null ? undefined : `Commandé par ${name}`;
  });
  protected readonly plan = computed(() => supplyPlanLabel(this.draft()));
  /** Une commande n'a pas de note par article : ces précisions se reprennent dans la sienne. */
  protected readonly notes = computed(() =>
    this.draft().lines.flatMap(({ label, note }) => (note === null ? [] : [`${label} : ${note}`])),
  );
}
