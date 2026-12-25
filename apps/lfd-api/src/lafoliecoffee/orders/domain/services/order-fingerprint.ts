import { createHash } from "node:crypto";

import type { BillingAddressPayload, FulfillmentMethod } from "@lfd/contracts";

/** Une ligne telle que l'empreinte la lit : son SKU, sa quantité, ses options. */
export interface FingerprintedLine {
  readonly sku: string;
  readonly quantity: number;
  readonly optionChoices?:
    | readonly { readonly group: string; readonly choice: string; readonly quantity: number }[]
    | undefined;
}

/**
 * **Ce dont l'empreinte est faite** — et donc tout ce que cette fonction lit.
 *
 * Un type structurel plutôt que `PlaceOrderPayload` : les deux surfaces de
 * passation portent le même panier sans porter le même contrat — la publique
 * n'a ni `settlement` ni société, et en ajouterait-on une troisième qu'elle
 * décrirait encore le même acheminement. Nommer les champs lus plutôt qu'un
 * payload entier est aussi ce qui rend visible la règle du dessous : ce qui
 * n'est pas ici ne compte pas dans l'empreinte.
 */
export interface OrderFingerprintMaterial {
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly pickupAddressId: string | null;
  readonly deliveryAddressId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  readonly requestedDeliveryDate: string;
  readonly lines: readonly FingerprintedLine[];
  /** Le bon de fidélité nommé — seule la passation du client connecté en porte un. */
  readonly voucherId?: string | undefined;
}

/**
 * **L'empreinte de ce qui a été demandé** — ce qui distingue un rejeu d'une
 * réutilisation de clé sur un panier corrigé.
 *
 * Sans elle, le chemin est le suivant : le client reçoit un refus, corrige son
 * panier, renvoie avec **la même clé** — et reçoit l'ANCIENNE commande. Le front
 * vide alors le panier corrigé et affiche les lignes du nouveau sur la commande
 * de l'ancien. Rien ne lève, rien ne se voit, et la correction est perdue.
 *
 * ## Ce qui entre, et ce qui n'entre pas
 *
 * Tout ce qui change **ce qu'on achète et où ça va** : les lignes, la date,
 * l'acheminement, la société. Rien de ce qui change seulement la façon de le
 * dire — la note libre en fait partie, et c'est un choix : corriger une faute
 * de frappe dans « merci de sonner » ne doit pas transformer un rejeu en refus.
 *
 * Le total vu (`expectedTotalCents`, plan `le-prix-d-un-panier.md`, T2) n'y entre
 * pas non plus, et c'est vital : après un refus `orders.total_changed`, le
 * client renvoie le MÊME panier avec le nouveau total sous la même clé ; s'il
 * entrait, ce renvoi serait pris pour une réutilisation de clé.
 *
 * Le cadeau attendu (`expectedGiftOfferId`, `plan-cadeaux-de-commande.md`, C6)
 * n'y entre pas, pour la même raison : après `orders.gift_exhausted`, le client
 * renvoie le MÊME panier sans lui. Et une réponse perdue se rejoue : si l'offre a
 * disparu de l'écran entre-temps, la clé doit rendre la commande déjà passée,
 * pas un refus. Il ne change ni ce qu'on achète ni où ça va.
 *
 * Les lignes sont **triées** avant hachage. Deux paniers identiques dont l'écran
 * a réordonné l'affichage sont le même panier ; les traiter comme deux
 * demandes différentes rendrait un refus à un client qui n'a rien changé.
 *
 * ## Pourquoi un hachage et pas le corps
 *
 * On ne compare jamais, on n'affiche jamais, on ne relit jamais : on veut
 * seulement savoir si c'est le même. Garder le corps entier ferait de cette
 * table une seconde copie des commandes — avec ses adresses et ses quantités —
 * pour un besoin qui tient en 64 caractères.
 */
export function orderFingerprint(
  payload: OrderFingerprintMaterial,
  companyId: string | null,
): string {
  const lines = [...payload.lines].map(lineMaterial).sort((a, b) => a.localeCompare(b));
  const material = JSON.stringify({
    // La société entre dans l'empreinte bien qu'elle ne soit plus dans le
    // payload : deux commandes identiques passées pour deux maisons différentes
    // sont deux commandes, et les confondre ferait rendre la seconde comme un
    // rejeu de la première.
    companyId,
    method: payload.fulfillmentMethod,
    pickupAddressId: payload.pickupAddressId,
    deliveryAddressId: payload.deliveryAddressId,
    // L'adresse livrée entre en ENTIER : c'est elle qui décide de la zone, donc
    // du frais. Deux commandes qui ne diffèrent que par la rue sont deux
    // commandes, même si tout le reste est identique.
    deliveryAddress: payload.deliveryAddress,
    requestedDeliveryDate: payload.requestedDeliveryDate,
    lines,
    // Le bon entre (plan des points, §11 bis S5) : sans lui, rejouer la clé
    // avec un AUTRE bon rendrait la première commande comme un rejeu. Absent,
    // il n'entre pas du tout — l'empreinte d'une commande sans bon est celle
    // d'avant le lot C, et une clé en vol au déploiement reste un rejeu.
    ...(payload.voucherId === undefined ? {} : { voucherId: payload.voucherId }),
  });
  return createHash("sha256").update(material).digest("hex");
}

/**
 * Le matériau d'une ligne. **Sans option, exactement `sku:quantité`** — une
 * clé en vol au déploiement des options reste un rejeu
 * (`plan-options-de-commande.md`, § 3.3). Avec options, un suffixe
 * `|["groupe","choix"]:quantité,…` trié : deux écrans qui citent les mêmes options
 * dans un autre ordre font le même panier. Les clés sont encodées en JSON,
 * pour qu'aucune clé de choix ne puisse imiter un séparateur.
 */
function lineMaterial(line: FingerprintedLine): string {
  const head = `${line.sku}:${String(line.quantity)}`;
  const options = line.optionChoices ?? [];
  if (options.length === 0) {
    return head;
  }
  const suffix = options
    .map((option) => `${JSON.stringify([option.group, option.choice])}:${String(option.quantity)}`)
    .sort((a, b) => a.localeCompare(b))
    .join(",");
  return `${head}|${suffix}`;
}
