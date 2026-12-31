import type { BillingAddressPayload, FulfillmentMethod, FulfillmentWindow } from '@lfd/contracts';

/** L'acheminement d'une commande en cours de saisie, tel que le panier l'enverra. */
export interface FulfillmentChoice {
  readonly method: FulfillmentMethod;
  readonly pickupAddressId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  /**
   * L'adresse dictée doit-elle rejoindre le carnet du compte ? Vrai seulement
   * pour une **saisie** — une entrée du carnet ne s'y ajoute pas deux fois.
   */
  readonly saveToBook: boolean;
  /**
   * L'entrée du carnet livrée — absente pour une adresse dictée ou un retrait.
   * C'est elle qui porte le mode de l'adresse (créneau ou échéance) : sans
   * elle, le serveur juge la fenêtre au réglage général.
   */
  readonly bookAddressId?: string;
  /**
   * L'heure convenue : une tranche de retrait, ou en livraison une échéance
   * (`start: null`), un créneau ou une heure fixe. `null` = **pas encore
   * choisie**, et `issue` le dit alors : rien ne part sans heure.
   */
  readonly window: FulfillmentWindow | null;
  /** Ce qui empêche d'acheminer, en clair — `null` quand tout est en place. */
  readonly issue: string | null;
}

/** L'heure retenue, et ce qui l'empêche de partir — `issue: null` = rien à redire. */
export interface JudgedWindow {
  readonly window: FulfillmentWindow | null;
  readonly issue: string | null;
}

/** Un retrait à ce point, à cette heure. */
export function pickupFulfillment(
  pickupAddressId: string | null,
  judged: JudgedWindow,
): FulfillmentChoice {
  return {
    method: 'pickup',
    pickupAddressId,
    deliveryAddress: null,
    saveToBook: false,
    window: judged.window,
    issue: judged.issue,
  };
}

/** Une livraison qui ne peut pas partir, et pourquoi. */
export function blockedDelivery(issue: string): FulfillmentChoice {
  return {
    method: 'delivery',
    pickupAddressId: null,
    deliveryAddress: null,
    saveToBook: false,
    window: null,
    issue,
  };
}
