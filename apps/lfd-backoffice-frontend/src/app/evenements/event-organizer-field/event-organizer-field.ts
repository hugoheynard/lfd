import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventOrganizerView, EventSupplierView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { organizerOptions } from '../event-organizer';
import { EventSuppliersService } from '../event-suppliers.service';

/**
 * **L'organisateur d'un événement**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 4 bis) : l'entité du
 * groupe qui commande aux fournisseurs, prise dans la même liste qu'eux. Le champ
 * n'enregistre rien : l'étape « Événement » l'envoie avec le reste.
 */
@Component({
  selector: 'app-event-organizer-field',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldListboxComponent,
    RouterLink,
  ],
  templateUrl: './event-organizer-field.html',
})
export class EventOrganizerField {
  private readonly api = inject(EventSuppliersService);

  /** L'entité en cours de saisie. */
  readonly value = model.required<string | null>();
  /** Celle qui est enregistrée, archivée depuis ou non. */
  readonly recorded = input.required<EventOrganizerView | null>();
  /** `events:write` et un événement en vigueur ; sinon le champ se lit seulement. */
  readonly canWrite = input.required<boolean>();

  /** `null` tant que la liste n'est pas lue. */
  private readonly suppliers = signal<readonly EventSupplierView[] | null>(null);
  protected readonly failed = signal(false);
  protected readonly loading = computed(() => this.suppliers() === null);
  protected readonly options = computed(() =>
    organizerOptions(this.suppliers() ?? [], this.recorded()),
  );
  /** La liste est lue, et il n'y a personne à choisir. */
  protected readonly nobody = computed(() => !this.loading() && this.options().length === 0);

  constructor() {
    effect(() => {
      if (this.canWrite()) {
        untracked(() => void this.load());
      }
    });
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.suppliers.set(await this.api.list());
    } catch {
      this.failed.set(true);
    }
  }
}
