import type { SaleUnit } from "@lfd/money";

/** Une ligne d'un bon remis : ce qui est parti, des pièces ou des grammes. */
export interface HandedOverLine {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/** Le bon remis du premier envoi d'une commande, tel que le complément le lit. */
export interface OriginHandedOverNote {
  /** Le jour de réception du bon, `AAAA-MM-JJ`. */
  readonly receivedOn: string | null;
  readonly lines: readonly HandedOverLine[];
}

/** Ce que les bons de livraison disent d'une commande d'origine. */
export interface OriginNotes {
  /** Un bon vivant d'un rang supérieur au premier : la commande est partie en plusieurs envois. */
  readonly beyondFirst: boolean;
  /** Le bon remis du premier envoi, ou `null` s'il n'y en a pas. */
  readonly firstHandedOver: OriginHandedOverNote | null;
}

/**
 * **Les bons de la commande d'origine d'un complément, et de ceux déjà écrits
 * sur elle**
 * (`le-pointage-et-les-rattrapages.md`) — déclaré par les commandes,
 * implémenté par les bons de livraison (`appBootstrap/wiring/packing/delivery-note-planning.module.ts`),
 * qui importent déjà les commandes : l'inverse ferait un cycle. Le palier du
 * complément se juge sur la quantité remise — le bon de l'origine et ceux des
 * compléments déjà écrits —, et un envoi de rang supérieur refuse le geste.
 */
export abstract class OriginNotesReader {
  abstract notesOf(orderId: string): Promise<OriginNotes>;

  /**
   * Les lignes des bons vivants et remis de ces commandes, tous rangs : ce
   * qui est parti, correction comprise. Une seule lecture ; rien sans commande.
   */
  abstract handedOverLinesOf(orderIds: readonly string[]): Promise<readonly HandedOverLine[]>;
}
