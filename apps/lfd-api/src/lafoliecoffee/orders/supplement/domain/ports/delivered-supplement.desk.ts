import type { SupplementRequestLine } from "../services/supplement-basis.js";
import type {
  SupplementLine,
  SupplementOfferedValue,
  SupplementSeen,
} from "../services/supplement-outcome.js";

/**
 * L'aperçu : le complément que le geste écrirait — au prix de la passation de
 * l'origine, sans frais de port, remis le jour de l'origine — ou le refus
 * qu'il dirait.
 */
export type DeliveredSupplementPreview =
  | {
      readonly kind: "possible";
      readonly seen: SupplementSeen;
      readonly originOrderNumber: string;
      /** `AAAA-MM-JJ` : le jour de réception de l'origine, celui du complément. */
      readonly receivedOn: string;
      /** L'instant du prix : la passation de l'origine, ou aujourd'hui (tarif inconnu ce jour-là). */
      readonly pricedAsOf: Date;
      /** `true` : aucun tarif au jour de l'origine, le prix est celui d'aujourd'hui. */
      readonly pricedToday: boolean;
      readonly lines: readonly SupplementLine[];
      readonly discountCents: number;
      /** L'origine est offerte ou interne : le complément l'est aussi, et voici ce qu'il vaut. */
      readonly withoutMoney: SupplementOfferedValue | null;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * L'intention qui scelle le geste (`OncePerIntent.runSealed`). La validation à
 * deux passe `proposal:<id>` comme acteur ET comme clé : qui reprend une
 * validation restée en cours retrouve le complément scellé, et rien n'est
 * refait.
 */
export interface DeliveredSupplementIntent {
  readonly actorId: string;
  readonly key: string;
}

/** Ce que l'appelant demande — `seen` tiré de l'aperçu qu'il a montré. */
export interface DeliveredSupplementRequest {
  readonly originOrderId: string;
  readonly lines: readonly SupplementRequestLine[];
  /** Le code du motif, dans la liste du geste. */
  readonly reasonCode: string;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /** La fiche staff de qui a CONSTATÉ — l'auteur de la proposition. */
  readonly staffUserId: string;
  /** La proposition validée qui demande le complément. */
  readonly proposalId: string;
  readonly seen: SupplementSeen;
  readonly intent: DeliveredSupplementIntent;
}

/** Ce que le geste a créé : la commande de complément. Rendu de nouveau au rejeu. */
export interface DeliveredSupplementPlaced {
  readonly supplementOrderId: string;
  readonly supplementOrderNumber: string;
}

/**
 * **Le guichet du complément constaté après coup**
 * (`le-pointage-et-les-rattrapages.md` révisé par le § 36) — le port que
 * les commandes PUBLIENT pour la validation à deux de la comptabilité, dans
 * le même bloc : elle l'injecte, jamais le bus d'un handler à l'autre.
 *
 * Un client a reçu un article de plus que son bon, et personne ne l'a saisi :
 * une petite commande à part naît, rattachée à l'origine, remise le jour de
 * l'origine, au prix de la passation de l'origine, sans frais de port, sur la
 * même facture. Au compte seulement, avant tout engagement ; aucun appel
 * réseau, aucun e-mail. Ni le fournil, ni le colisage, ni le comptoir, ni les
 * tournées ne la voient.
 */
export abstract class DeliveredSupplementDesk {
  /**
   * Ce que le geste ferait, sans verrou ni écriture. Une indication, pas une
   * promesse : le geste relit tout sous verrou.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws les refus de la porte du prix sur la saisie (article inconnu,
   *   réservé, hors carte ou hors tarif convenu, unité ou pas faux).
   */
  abstract preview(
    originOrderId: string,
    lines: readonly SupplementRequestLine[],
  ): Promise<DeliveredSupplementPreview>;

  /**
   * Écrit le complément, ou refuse sans rien écrire. Scellé par l'intention :
   * un rejeu rend le même complément sans le refaire.
   *
   * @throws {DeliveredSupplementSeenChangedError} le complément n'est plus celui que l'auteur a vu.
   * @throws {DeliveredSupplementRefusedError} @throws {SupplementNothingToBillError}
   * @throws les erreurs d'intention (`GestureInFlightError`, `IntentKeyReusedError`).
   */
  abstract close(request: DeliveredSupplementRequest): Promise<DeliveredSupplementPlaced>;
}
