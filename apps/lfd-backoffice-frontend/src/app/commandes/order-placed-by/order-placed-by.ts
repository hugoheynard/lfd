import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AdminOrderView } from '@lfd/contracts';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldIconComponent,
  FoldLinkComponent,
} from 'fold-ng';
import { SectionTitle } from '@lfd/b2b-ui/order';

import type { OrderEntryStep } from '@lfd/b2b-ui/order';
import { entryOriginLabelOf } from '../order-entry-origin';
import { customerActorLine } from '../order-trail';

/** Le contact de la commande, déjà mis en mots. */
export interface PlacedByLines {
  /** « Prénom Nom » du client, ou son e-mail s'il n'a pas de nom. */
  readonly person: string;
  /**
   * `null` : une fiche particulier ouverte au comptoir sans adresse (la chaîne
   * vide, `commande-particulier-reglee-en-boutique.md`, § 8.5) — la carte dit alors
   * « pas d'adresse » plutôt qu'un lien vide.
   */
  readonly email: string | null;
  readonly phone: string | null;
}

/** Ce qu'on lit d'une personne sans nom ni adresse : jamais un vide. */
const NO_ADDRESS = 'Sans nom ni adresse';

/** Met en mots le contact. Sans nom, la personne se dit par son e-mail. */
export function placedByLines(order: Pick<AdminOrderView, 'placedBy'>): PlacedByLines {
  const { customer } = order.placedBy;
  const email = customer.email.trim() === '' ? null : customer.email;
  const name = `${customer.firstName} ${customer.lastName}`.trim();
  const person = name === '' ? (email ?? NO_ADDRESS) : name;
  return { person, email, phone: customer.phone };
}

/**
 * **Qui a pris la commande** — la première étape de l'avancement côté staff.
 * « saisie par X », précédé de l'origine quand on la connaît (« Prise au
 * comptoir — saisie par X ») ; « Passée par le client » quand personne de
 * l'équipe ne l'a saisie. Un membre que l'annuaire ne nomme plus reste
 * « l'équipe » : on ne fabrique pas un nom.
 */
export function entryStepOf(
  order: Pick<AdminOrderView, 'placedBy' | 'placedByStaffId' | 'entryOrigin' | 'trail'>,
): OrderEntryStep {
  if (order.placedByStaffId === null) {
    const by = order.trail?.placedBy;
    return {
      label: 'Prise par le client',
      detail: by?.kind === 'customer' ? customerActorLine(by) : null,
    };
  }
  return {
    label: entryOriginLabelOf(order.entryOrigin) ?? 'Prise par l’équipe',
    detail: `saisie par ${order.placedBy.staffName ?? 'l’équipe'}`,
  };
}

/**
 * **Le contact de la commande** — la personne à rappeler, et de quoi la
 * joindre d'un geste. Une carte du rail de « Détail » ; qui l'a prise est la
 * première étape de l'avancement (`entryStepOf`). La société n'y est pas : la bande de tête la
 * nomme déjà. Lu de la vue staff (`AdminOrderView.placedBy`), que les routes
 * client ne servent pas.
 */
@Component({
  selector: 'app-order-placed-by',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionTitle,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldIconComponent,
    FoldLinkComponent,
  ],
  templateUrl: './order-placed-by.html',
  styleUrl: './order-placed-by.scss',
})
export class OrderPlacedByComponent {
  readonly order = input.required<AdminOrderView>();

  protected readonly lines = computed(() => placedByLines(this.order()));
  /**
   * Qui prévient le client à notre place : l'application tierce qui a encaissé,
   * ou l'organisateur de l'événement qui facture. Aucun e-mail ne part alors de
   * chez nous (`commande-particulier-reglee-en-boutique.md`, § 8.7) ; `null` sinon.
   */
  protected readonly tellsCustomer = computed<string | null>(() => {
    switch (this.order().settlement) {
      case 'third_party_app':
        return 'L’application tierce';
      case 'billed_outside':
        return 'L’organisateur de l’événement';
      default:
        return null;
    }
  });
}
