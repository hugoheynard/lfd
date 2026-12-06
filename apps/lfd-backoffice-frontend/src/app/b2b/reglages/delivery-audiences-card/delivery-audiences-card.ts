import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { CustomerAudience, DeliveryAvailabilityView } from '@lfd/contracts';
import type { DeliveryAvailabilityPatch } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldFieldsetComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryAvailabilityService } from '../delivery-availability.service';

/** Les deux cases, telles qu'on les coche avant d'enregistrer. */
interface AudiencesDraft {
  readonly openToB2b: boolean;
  readonly openToB2c: boolean;
}

/** Ce qu'une case décochée retire, dit du point de vue de la clientèle. */
const CLOSED_SENTENCE: Readonly<Record<CustomerAudience, string>> = {
  b2b: 'Les pros ne peuvent plus choisir la livraison.',
  b2c: 'Les particuliers ne peuvent plus choisir la livraison.',
};

/** Qui perd la livraison, dans l'avertissement d'avant enregistrement. */
const CLIENTELE: Readonly<Record<CustomerAudience, string>> = {
  b2b: 'aux pros',
  b2c: 'aux particuliers',
};

/**
 * **④ — à quelles clientèles la livraison est proposée**. L'interrupteur
 * n'existe plus qu'ici, posé sur « Qui commande »
 * (`documentation/commandes/passation/qui-commande.md`,
 * § 3.4) ; la page des zones garde le mode de fenêtre, les marges et les frais.
 *
 * Les cases posent un BROUILLON : seul « Enregistrer » écrit, et fermer une
 * clientèle qui avait la livraison s'annonce AVANT, dans un avertissement qui
 * dit ce que le geste retire (un clic de travers retirait un service à toute
 * une clientèle — Hugo, 2026-09-15). Le serveur refuse ensuite une livraison
 * fermée (409), équipe comprise. Après un envoi accepté, la carte relit et
 * rend le réglage (`changed`) ; un refus reste dans la carte, sans rien
 * appliquer.
 */
@Component({
  selector: 'app-delivery-audiences-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldFieldsetComponent,
  ],
  templateUrl: './delivery-audiences-card.html',
  styleUrl: './delivery-audiences-card.scss',
})
export class DeliveryAudiencesCard {
  private readonly service = inject(DeliveryAvailabilityService);
  private readonly permissions = inject(PermissionsStore);

  /** Le réglage tel que le serveur le tient. */
  readonly settings = input.required<DeliveryAvailabilityView>();
  /** Le réglage relu après un envoi accepté. */
  readonly changed = output<DeliveryAvailabilityView>();

  protected readonly canWrite = computed(() => this.permissions.can('delivery_availability:write'));
  protected readonly draft = signal<AudiencesDraft>({ openToB2b: true, openToB2c: true });
  protected readonly saving = signal(false);
  /** Le dernier refus, en clair ; `null` quand le dernier envoi a abouti. */
  protected readonly failure = signal<string | null>(null);

  /** Les cases qui diffèrent du serveur, ou `null`. */
  protected readonly patch = computed<DeliveryAvailabilityPatch | null>(() => {
    const saved = this.settings();
    const draft = this.draft();
    const patch: { openToB2b?: boolean; openToB2c?: boolean } = {};
    if (draft.openToB2b !== saved.openToB2b) {
      patch.openToB2b = draft.openToB2b;
    }
    if (draft.openToB2c !== saved.openToB2c) {
      patch.openToB2c = draft.openToB2c;
    }
    return Object.keys(patch).length === 0 ? null : patch;
  });

  /** « aux pros », « aux particuliers », « aux pros et aux particuliers » : qui perdrait la livraison. */
  protected readonly closingLabel = computed(() => {
    const saved = this.settings();
    const draft = this.draft();
    const lost: CustomerAudience[] = [];
    if (saved.openToB2b && !draft.openToB2b) {
      lost.push('b2b');
    }
    if (saved.openToB2c && !draft.openToB2c) {
      lost.push('b2c');
    }
    return lost.map((audience) => CLIENTELE[audience]).join(' et ');
  });

  constructor() {
    // Un réglage servi neuf remet le brouillon à son état.
    effect(() => {
      const view = this.settings();
      this.draft.set({ openToB2b: view.openToB2b, openToB2c: view.openToB2c });
    });
  }

  /** La phrase sous une case décochée ; rien sous une case cochée. */
  protected closedSentence(audience: CustomerAudience, open: boolean): string {
    return open ? '' : CLOSED_SENTENCE[audience];
  }

  /** Coche ou décoche, sans rien écrire. */
  protected set(audience: CustomerAudience, open: boolean): void {
    this.draft.update((draft) =>
      audience === 'b2b' ? { ...draft, openToB2b: open } : { ...draft, openToB2c: open },
    );
  }

  /** Revient au réglage servi. */
  protected reset(): void {
    const saved = this.settings();
    this.draft.set({ openToB2b: saved.openToB2b, openToB2c: saved.openToB2c });
    this.failure.set(null);
  }

  /** Envoie ce qui a changé, relit et rend le réglage. Un refus garde le brouillon, avec la raison. */
  protected async save(): Promise<void> {
    const patch = this.patch();
    if (patch === null || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.failure.set(null);
    try {
      await this.service.update(patch);
      this.changed.emit(await this.service.read());
    } catch (error) {
      this.failure.set(
        httpErrorMessage(error, "Le réglage de livraison n'a pas pu être enregistré."),
      );
    } finally {
      this.saving.set(false);
    }
  }
}
