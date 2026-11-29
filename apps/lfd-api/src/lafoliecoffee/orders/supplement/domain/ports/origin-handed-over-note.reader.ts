import type { SaleUnit } from "@lfd/money";

/** Le bon remis du premier envoi d'une commande, tel que le complément le lit. */
export interface OriginHandedOverNote {
  /** Le jour de réception du bon, `AAAA-MM-JJ`. */
  readonly receivedOn: string | null;
  /** Ce qui est parti, des pièces ou des grammes. */
  readonly lines: readonly {
    readonly sku: string;
    readonly quantity: number;
    readonly saleUnit: SaleUnit;
  }[];
}

/** Ce que les bons de livraison disent d'une commande d'origine. */
export interface OriginNotes {
  /** Un bon vivant d'un rang supérieur au premier : la commande est partie en plusieurs envois. */
  readonly beyondFirst: boolean;
  /** Le bon remis du premier envoi, ou `null` s'il n'y en a pas. */
  readonly firstHandedOver: OriginHandedOverNote | null;
}

/**
 * **Les bons de la commande d'origine d'un complément**
 * (`plan-pointage-avant-facture.md`, §§ 35 et 36) — déclaré par les commandes,
 * implémenté par les bons de livraison (`appBootstrap/delivery-note-planning.module.ts`),
 * qui importent déjà les commandes : l'inverse ferait un cycle. Le palier du
 * complément se juge sur la quantité du bon remis, et un envoi de rang
 * supérieur refuse le geste.
 */
export abstract class OriginNotesReader {
  abstract notesOf(orderId: string): Promise<OriginNotes>;
}
