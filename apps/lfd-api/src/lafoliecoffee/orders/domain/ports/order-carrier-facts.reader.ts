import type { SheetCrate } from "../../../../production/channels/commerce/index.js";
import type { SheetContact } from "@lfd/contracts";

/** Ce que le livreur doit savoir et que la seule `OrderView` ne porte pas. */
export interface OrderCarrierFacts {
  /** Qui appeler : le contact de la commande, sinon le détenteur du compte ; `null` : personne. */
  readonly contact: SheetContact | null;
  /** Le contenant à récupérer à cette adresse ; `null` : aucun. */
  readonly crate: SheetCrate | null;
}

/**
 * **Ce que le bon de livraison du transporteur dit de plus que celui du
 * client** : le contact de repli et le contenant à récupérer, résolus par les
 * mêmes règles que la fiche de commande du fournil.
 *
 * Un port à lui (ISP) : `OrderReader` sert aussi le client, à qui le repli sur
 * le détenteur n'a rien à apprendre.
 */
export abstract class OrderCarrierFactsReader {
  /** Par identifiant ; une commande absente n'a pas d'entrée. */
  abstract ofOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, OrderCarrierFacts>>;
}

/** Aucun fait lu : le BL du transporteur ne dit que ce que la commande porte. */
export class NoOrderCarrierFacts extends OrderCarrierFactsReader {
  ofOrders(): Promise<ReadonlyMap<string, OrderCarrierFacts>> {
    return Promise.resolve(new Map());
  }
}
