import { signal } from '@angular/core';

import type {
  FulfillmentMethod,
  FulfillmentWindow,
  OrderOfferNature,
  StaffSettlement,
} from '@lfd/contracts';

import type { FulfillmentChoice } from './acheminement-commande/acheminement-commande';
import type { OrderEntryKind } from './immediate-pickup';

/** Le choix « une autre adresse » — sentinelle, jamais un identifiant. */
export const NEW_ADDRESS = '__new__';

/** Une adresse **dictée** au téléphone, en cours de saisie. */
export interface DraftAddress {
  readonly ligne1: string;
  readonly ligne2: string;
  readonly codePostal: string;
  readonly ville: string;
}

export const EMPTY_ADDRESS: DraftAddress = {
  ligne1: '',
  ligne2: '',
  codePostal: '',
  ville: '',
};

/** L'état sérialisable du brouillon — ce qu'on garde, ce qu'on relit. */
export interface DraftSnapshot {
  readonly buyerUserId: string | null;
  readonly method: FulfillmentMethod;
  readonly pickupId: string;
  readonly addressId: string;
  readonly address: DraftAddress;
  readonly keepAddress: boolean;
  /** La tranche convenue, ou `null` — le commercial n'a pas encore choisi. */
  readonly window: FulfillmentWindow | null;
  readonly requestedDate: string;
  readonly note: string;
  readonly settlement: StaffSettlement;
  /** La nature d'une commande offerte, même avant que le texte soit écrit. */
  readonly offerNature: OrderOfferNature | null;
  /** Le texte du motif d'une commande offerte, tel que tapé. */
  readonly offerNote: string;
  /** Prévenir le client d'une commande offerte — décoché par défaut (Hugo, 2026-11-23). */
  readonly offerNotifiesCustomer: boolean;
  /** « Offrir la livraison » d'une commande facturée ou réglée. */
  readonly offerDelivery: boolean;
  /** Le motif du dépassement des limites de produit ; vide sans dépassement. */
  readonly itemLimitReason: string;
  /** La commande planifiée que la saisie reprend ; absente pour une saisie ordinaire. */
  readonly plannedColumn?: PlannedColumnRef;
}

/**
 * **La commande planifiée manquée que la saisie reprend**
 * (`plan-reprise-commande-sans-creneau.md`, § 3.3) : son identifiant, renvoyé
 * à chaque enregistrement et à la passation, et son jour, pour le bandeau.
 */
export interface PlannedColumnRef {
  readonly id: string;
  /** `AAAA-MM-JJ` : le jour de service de la colonne, celui du brouillon repris. */
  readonly day: string;
}

/**
 * **Tout ce qui n'est pas un article** dans la commande en cours de saisie : à
 * qui elle est portée, comment elle s'achemine, quand, avec quelle note, et
 * comment elle se règle.
 *
 * Une classe de signaux comme {@link CartStore}, et pour la même raison — une
 * instance par écran, jamais un service racine : deux onglets ouverts sur deux
 * clients ne partagent pas un brouillon.
 *
 * **Pourquoi l'état sort des composants.** Il vivait dans le panier et dans le
 * sélecteur d'acheminement. En mobile, le panier s'ouvre en tiroir : le panneau
 * est monté à l'ouverture et détruit à la fermeture, donc la date, la note et le
 * mode de règlement disparaissaient à chaque aller-retour vers le catalogue —
 * silencieusement, ce qui est le pire des deux mondes. Ici, ils survivent au
 * composant qui les affiche. C'est aussi ce qui rend le brouillon **copiable**
 * d'un coup, pour le mettre de côté et le reprendre.
 */
export class DraftStore {
  readonly buyerUserId = signal<string | null>(null);
  readonly method = signal<FulfillmentMethod>('pickup');
  /** `''` = le point par défaut. */
  readonly pickupId = signal('');
  /** `''` = la première du carnet ; {@link NEW_ADDRESS} = la saisie. */
  readonly addressId = signal('');
  readonly address = signal<DraftAddress>(EMPTY_ADDRESS);
  readonly keepAddress = signal(false);
  /**
   * La tranche de retrait convenue. `null` = **pas encore choisie**, et le
   * panier refuse de partir tant qu'elle l'est.
   *
   * Le premier créneau du point est pré-rempli, pour que le panier ait son
   * prix sans attendre (décidé par Hugo le 2026-11-21) — et marqué
   * {@link windowProposed} tant que le commercial ne l'a pas choisi : une heure
   * suggérée ne doit pas se lire comme une heure convenue avec le client.
   */
  readonly window = signal<FulfillmentWindow | null>(null);
  /** La tranche est celle que l'écran a proposée, personne ne l'a choisie. */
  readonly windowProposed = signal(false);
  readonly requestedDate = signal(tomorrowIso());
  /** La date est celle de départ (demain), personne ne l'a choisie. */
  readonly dateProposed = signal(true);
  readonly note = signal('');
  readonly settlement = signal<StaffSettlement>('link');
  /**
   * Le motif d'une commande offerte : sa nature et son texte. Gardés dans le
   * brouillon conservé même incomplets, et même quand un autre règlement est
   * choisi : revenir à « Offerte » ne doit pas faire retaper le motif.
   */
  readonly offerNature = signal<OrderOfferNature | null>(null);
  readonly offerNote = signal('');
  readonly offerNotifiesCustomer = signal(false);
  /**
   * « Offrir la livraison », sous le droit d'offrir. Gardée au brouillon : sinon
   * une reprise facturerait le port promis au client.
   */
  readonly offerDelivery = signal(false);
  /**
   * « Retrait immédiat » ou « Commande programmée » (lot L6, comptoir). Hors
   * du brouillon conservé : un raccourci vaut pour l'instant où le client est
   * devant le comptoir, jamais pour une saisie reprise plus tard.
   */
  readonly entry = signal<OrderEntryKind>('scheduled');
  /**
   * L'engagement budgétaire d'un organisme public (plan clients publics,
   * § 6 quater) : le numéro de son bon de commande et le code service. Hors
   * du brouillon conservé — il ne voyage qu'avec la passation, et
   * l'estimation l'ignore. Le code se préremplit du défaut de la fiche ; le
   * numéro, de l'engagement en cours, tant que personne ne l'a saisi.
   */
  readonly commitmentNumber = signal('');
  /** Le numéro a été saisi (même effacé) : plus aucune proposition ne le remplace. */
  readonly commitmentNumberTyped = signal(false);
  readonly commitmentServiceCode = signal('');
  /**
   * La référence de commande donnée par le client (son bon de commande),
   * facultative, demandée seulement si sa société en donne. Hors du brouillon
   * conservé, comme l'engagement : elle ne voyage qu'avec la passation.
   */
  readonly externalOrderNumber = signal('');
  /**
   * « Facturer cette commande à part » : une décision de cette commande, non
   * cochée au départ. Hors du brouillon conservé : elle ne voyage qu'avec la
   * passation.
   */
  readonly separateInvoice = signal(false);

  /**
   * « Passer outre » la limite d'un produit (plan des dépassements, § 3.5) :
   * le geste ouvert, et son motif. Hors du brouillon conservé — un motif vaut
   * pour la saisie en cours, jamais pour une reprise un autre jour.
   */
  readonly itemLimitOverriding = signal(false);
  readonly itemLimitReason = signal('');
  /**
   * Le serveur a refusé faute de motif : le panier se rouvre sur ses lignes,
   * où vit le champ, puis remet le drapeau à faux.
   */
  readonly itemLimitReasonAsked = signal(false);

  /**
   * La commande planifiée reprise, `null` pour une saisie ordinaire. Elle
   * voyage avec le brouillon conservé et la passation ; « Détacher » la
   * retire, et la saisie redevient ordinaire.
   */
  readonly plannedColumn = signal<PlannedColumnRef | null>(null);

  /**
   * L'acheminement **résolu** par le sélecteur (point, adresse, tranche, et ce
   * qui manque encore) — `null` tant qu'il n'a rien émis. Une dérivation, pas
   * une décision : hors du brouillon conservé. Il vit ici et non dans la
   * colonne parce que la page en a besoin pour composer l'estimation (lot P2),
   * y compris quand le panier est replié dans son tiroir.
   */
  readonly fulfillment = signal<FulfillmentChoice | null>(null);

  /**
   * Combien de fois la saisie a été remplacée d'un bloc (brouillon repris, remise à
   * zéro). Un écran qui garde des frappes à lui les oublie quand il change : sinon
   * il montrerait une heure et en enverrait une autre.
   */
  readonly replaced = signal(0);

  /** Une saisie du numéro d'engagement : elle prend le pas sur la proposition. */
  typeCommitmentNumber(number: string): void {
    this.commitmentNumber.set(number);
    this.commitmentNumberTyped.set(true);
  }

  /** Le numéro qui vaut : celui saisi, sinon celui que l'engagement en cours propose. */
  commitmentNumberFor(proposed: string): string {
    return this.commitmentNumberTyped() ? this.commitmentNumber() : proposed;
  }

  /** Change le règlement : la facture à part se rechoisit, elle ne vaut qu'au compte. */
  chooseSettlement(settlement: StaffSettlement): void {
    this.settlement.set(settlement);
    this.separateInvoice.set(false);
  }

  /** Modifie un champ de l'adresse dictée. */
  patchAddress(patch: Partial<DraftAddress>): void {
    this.address.update((address) => ({ ...address, ...patch }));
  }

  snapshot(): DraftSnapshot {
    return {
      buyerUserId: this.buyerUserId(),
      method: this.method(),
      pickupId: this.pickupId(),
      addressId: this.addressId(),
      address: this.address(),
      keepAddress: this.keepAddress(),
      window: this.window(),
      requestedDate: this.requestedDate(),
      note: this.note(),
      settlement: this.settlement(),
      offerNature: this.offerNature(),
      offerNote: this.offerNote(),
      offerNotifiesCustomer: this.offerNotifiesCustomer(),
      offerDelivery: this.offerDelivery(),
      itemLimitReason: this.itemLimitReason(),
      ...plannedColumnOf(this.plannedColumn()),
    };
  }

  restore(snapshot: DraftSnapshot): void {
    this.buyerUserId.set(snapshot.buyerUserId);
    this.method.set(snapshot.method);
    this.pickupId.set(snapshot.pickupId);
    this.addressId.set(snapshot.addressId);
    this.address.set(snapshot.address);
    this.keepAddress.set(snapshot.keepAddress);
    this.window.set(snapshot.window);
    this.requestedDate.set(snapshot.requestedDate);
    this.note.set(snapshot.note);
    this.chooseSettlement(snapshot.settlement);
    this.offerNature.set(snapshot.offerNature);
    this.offerNote.set(snapshot.offerNote);
    this.offerNotifiesCustomer.set(snapshot.offerNotifiesCustomer);
    this.offerDelivery.set(snapshot.offerDelivery);
    this.plannedColumn.set(snapshot.plannedColumn ?? null);
    // Un motif gardé dit que l'équipe avait choisi de passer outre.
    this.itemLimitReason.set(snapshot.itemLimitReason);
    this.itemLimitOverriding.set(snapshot.itemLimitReason.trim() !== '');
    // Un brouillon repris porte des choix : ils ne sont plus des propositions.
    this.windowProposed.set(false);
    this.dateProposed.set(false);
    // L'acheminement résolu était celui de la saisie d'avant : le sélecteur le redit.
    this.fulfillment.set(null);
    this.replaced.update((times) => times + 1);
  }

  reset(): void {
    this.entry.set('scheduled');
    this.commitmentNumber.set('');
    this.commitmentNumberTyped.set(false);
    this.commitmentServiceCode.set('');
    this.externalOrderNumber.set('');
    this.itemLimitOverriding.set(false);
    this.itemLimitReason.set('');
    this.itemLimitReasonAsked.set(false);
    this.restore({
      buyerUserId: null,
      method: 'pickup',
      pickupId: '',
      addressId: '',
      address: EMPTY_ADDRESS,
      keepAddress: false,
      window: null,
      requestedDate: tomorrowIso(),
      note: '',
      settlement: 'link',
      offerNature: null,
      offerNote: '',
      offerNotifiesCustomer: false,
      offerDelivery: false,
      itemLimitReason: '',
    });
    this.dateProposed.set(true);
  }
}

/** La clé omise quand la saisie ne reprend aucune commande planifiée. */
function plannedColumnOf(ref: PlannedColumnRef | null): {
  readonly plannedColumn?: PlannedColumnRef;
} {
  return ref === null ? {} : { plannedColumn: ref };
}

/**
 * Demain, en `AAAA-MM-JJ` local. Le jour de service est **obligatoire** ; le
 * proposer à J+1 plutôt que vide colle au cas courant (on saisit la veille pour
 * le lendemain) et évite d'ouvrir l'écran sur un bouton déjà bloqué.
 */
export function tomorrowIso(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const month = `${day.getMonth() + 1}`.padStart(2, '0');
  return `${day.getFullYear()}-${month}-${`${day.getDate()}`.padStart(2, '0')}`;
}
