import type { SubstitutionReadPricing } from "@lfd/contracts";
import type { SaleUnit } from "@lfd/money";

import type { DeliveredSupplementPlaced } from "../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import type { SupplementLine } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type { DeliveredCorrectionLine } from "../services/delivered-correction-outcome.js";
import type { ReplacedRequest, SubstitutionSeen } from "../services/substitution-outcome.js";
import type { WithoutMoneyValueChange } from "../services/without-money-value.js";

/** Le remplaçant, tel que la saisie le dit : des pièces, ou des grammes au poids. */
export interface ReplacementRequest {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/** Une ligne : ce qui a été remplacé, et par quoi. */
export interface SubstitutionPair {
  readonly replaced: ReplacedRequest;
  readonly replacement: ReplacementRequest;
}

/** Les lignes d'un remplacement, une au moins, remplacées en un seul geste. */
export interface SubstitutionArticles {
  readonly lines: readonly SubstitutionPair[];
}

/** L'aperçu : ce que le remplacement ferait du bon et du complément, ou le refus qu'il dirait. */
export type SubstitutionPreview =
  | {
      readonly kind: "possible";
      readonly seen: SubstitutionSeen;
      readonly noteNumber: string;
      readonly correctionLines: readonly DeliveredCorrectionLine[];
      /** `AAAA-MM-JJ` : le jour de réception de la commande, celui du complément. */
      readonly receivedOn: string;
      /** L'instant du prix du remplaçant : la passation, ou aujourd'hui (tarif inconnu ce jour-là). */
      readonly pricedAsOf: Date;
      /** `true` : aucun tarif au jour de l'origine, le prix est celui d'aujourd'hui. */
      readonly pricedToday: boolean;
      readonly supplementLines: readonly SupplementLine[];
      /** Les remises du complément, plafond compris, HT. */
      readonly discountCents: number;
      readonly totalAfterCents: number;
      /** Une commande offerte ou interne : ce qu'elle vaut, bon corrigé et complément compris. */
      readonly withoutMoney: WithoutMoneyValueChange | null;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * L'intention qui scelle le geste (`OncePerIntent.runSealed`). La validation à
 * deux passe `proposal:<id>` comme acteur ET comme clé : qui reprend une
 * validation restée en cours retrouve le remplacement scellé, et rien n'est
 * refait.
 */
export interface SubstitutionIntent {
  readonly actorId: string;
  readonly key: string;
}

/** Ce que l'appelant demande — `seen` tiré de l'aperçu qu'il a montré. */
export interface SubstitutionRequest {
  readonly orderId: string;
  readonly articles: SubstitutionArticles;
  /**
   * `true` : la proposition est rangée sous la forme à une ligne (le remplacé
   * et le remplaçant à la racine). Son intention s'empreinte sur cette forme,
   * pour qu'une validation reprise retrouve son remplacement scellé.
   */
  readonly singleStored: boolean;
  /** Le code du motif, dans la liste du geste. */
  readonly reasonCode: string;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /** La fiche staff de qui a CONSTATÉ — l'auteur de la proposition. */
  readonly staffUserId: string;
  /** La proposition validée qui demande le remplacement. */
  readonly proposalId: string;
  /**
   * Le prix choisi ; `legacy_ceiling` pour une proposition d'avant le choix,
   * dont l'intention se scelle alors sur le même sujet qu'avant.
   */
  readonly pricing: SubstitutionReadPricing;
  readonly seen: SubstitutionSeen;
  readonly intent: SubstitutionIntent;
}

/**
 * **Le guichet du remplacement d'un article** (`le-pointage-et-les-rattrapages.md`, partie 7, révisé par le § 36) — le port que les bons de livraison
 * PUBLIENT pour la validation à deux de la comptabilité, dans le même bloc.
 *
 * Un article manquait, et un autre a été mis à la place sans être saisi. En
 * UNE unité de travail, scellée UNE fois : le bon remis de la commande perd
 * l'article remplacé (une correction, P6), et le remplaçant entre par un
 * complément (P7) au prix de la passation de la commande, au prix choisi
 * (ramené au prix commandé, ou au prix du remplacement). Au compte seulement,
 * avant tout engagement ; aucun appel réseau, aucun e-mail.
 */
export abstract class SubstitutionDesk {
  /**
   * Ce que le remplacement ferait, sans verrou ni écriture. Une indication,
   * pas une promesse : le geste relit tout sous verrou.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws les refus de la porte du prix sur la saisie du remplaçant.
   */
  abstract preview(
    orderId: string,
    articles: SubstitutionArticles,
    pricing: SubstitutionReadPricing,
  ): Promise<SubstitutionPreview>;

  /**
   * Remplace, ou refuse sans rien écrire. Scellé par l'intention : un rejeu
   * rend le même complément sans le refaire.
   *
   * @throws {SubstitutionSeenChangedError} ce que l'auteur a vu n'est plus vrai.
   * @throws {SubstitutionRefusedError} et les refus de la correction et du complément.
   * @throws les erreurs d'intention (`GestureInFlightError`, `IntentKeyReusedError`).
   */
  abstract close(request: SubstitutionRequest): Promise<DeliveredSupplementPlaced>;
}
