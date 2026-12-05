import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type {
  DeliveredCorrectionLine,
  DeliveredCorrectionSeen,
} from "../services/delivered-correction-outcome.js";
import type { WithoutMoneyValueChange } from "../services/without-money-value.js";

/** L'aperçu : ce que la correction ferait du bon remis, ou le refus qu'elle dirait. */
export type DeliveredCorrectionPreview =
  | {
      readonly kind: "correctable";
      readonly noteNumber: string;
      readonly seen: DeliveredCorrectionSeen;
      readonly lines: readonly DeliveredCorrectionLine[];
      /**
       * Une commande offerte ou interne : le bon reste à zéro, et ce qui
       * change est ce qu'elle vaut, TTC, avant et après. `null` sinon.
       */
      readonly withoutMoney: WithoutMoneyValueChange | null;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * L'intention qui scelle le geste (`OncePerIntent.runSealed`). La validation à
 * deux passe `proposal:<id>` comme acteur ET comme clé : qui reprend une
 * validation restée en cours retrouve le geste scellé, et rien n'est refait.
 */
export interface DeliveredCorrectionIntent {
  readonly actorId: string;
  readonly key: string;
}

/** Ce que l'appelant demande — `seen` tiré de l'aperçu qu'il a montré. */
export interface DeliveredCorrectionRequest {
  readonly orderId: string;
  /** Ce qui est vraiment parti : chaque article de la commande, une fois. */
  readonly departing: readonly DepartingQuantity[];
  /** Le code du motif, dans la liste du geste. */
  readonly reasonCode: string;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /** La fiche staff de qui a CONSTATÉ — l'auteur de la proposition. */
  readonly staffUserId: string;
  /** La proposition validée qui demande la correction. */
  readonly proposalId: string;
  readonly seen: DeliveredCorrectionSeen;
  readonly intent: DeliveredCorrectionIntent;
}

/**
 * **Le guichet du livré corrigé** (`le-pointage-et-les-rattrapages.md` et
 * 34) — le port que les bons de livraison PUBLIENT pour la validation à deux
 * de la comptabilité, dans le même bloc : elle l'injecte, jamais le bus d'un
 * handler à l'autre. Un client a reçu moins que son bon remis ne le dit, et
 * personne ne l'a saisi au départ : le bon prend une nouvelle version, le
 * solde suit. Au compte seulement, avant tout engagement ; aucun appel réseau.
 *
 * Les bons nés avant le 2026-11-25 n'ont aucune version figée : le contenu
 * d'origine d'un tel bon manquera à son historique une fois corrigé.
 */
export abstract class DeliveredCorrectionDesk {
  /**
   * Ce que la correction ferait, sans verrou ni écriture. Une indication, pas
   * une promesse : le geste relit tout sous verrou.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {DeliveredInputInvalidError} la saisie ne tient pas contre la commande.
   */
  abstract preview(
    orderId: string,
    departing: readonly DepartingQuantity[],
  ): Promise<DeliveredCorrectionPreview>;

  /**
   * Corrige, ou refuse sans rien écrire. Scellé par l'intention : un rejeu ne
   * refait rien.
   *
   * @throws {DeliveredCorrectionSeenChangedError} le bon n'est plus celui que l'auteur a vu.
   * @throws {DeliveredCorrectionRefusedError} @throws {DeliveredInputInvalidError}
   * @throws les erreurs d'intention (`GestureInFlightError`, `IntentKeyReusedError`).
   */
  abstract close(request: DeliveredCorrectionRequest): Promise<void>;
}
