import type { AdminOrderEstimatePayload, AdminPlaceOrderPayload } from "@lfd/contracts";

import type { PromotionBuyerKind } from "../../../promotions/domain/promotion-targeting.js";
import type { DraftPolicy } from "../../application/services/order-drafting.service.js";
import type { OrderGiftLine } from "../../domain/value-objects/gift-line.js";
import type { RevisedFrom } from "../../revision/application/services/revised-line-pricing.js";
import type { Backorder } from "../domain/entities/backorder.js";
import {
  BackorderNotFoundError,
  BackorderOriginNotFoundError,
  ParticularBackorderNotConvertibleError,
} from "../domain/errors/backorder-errors.js";
import type { BackorderRepository } from "../domain/ports/backorder.repository.js";
import type {
  BackorderOriginReplay,
  BackorderReplayReader,
} from "../domain/ports/backorder-replay.reader.js";
import {
  backorderOptionChoicesOf,
  type OriginOptionedLine,
} from "../domain/services/backorder-option-choices.js";
import { sharedRemainderOf } from "../domain/services/backorder-gift-share.js";
import { backorderReplayOf } from "../domain/services/backorder-replay.js";

/**
 * **La politique d'une commande issue d'un reliquat** (`documentation/commandes/reliquat/reliquat.md`, § 6.3) : le
 * prix d'origine rejoué, le port offert (décision 7) et aucune surtaxe de
 * retard (décision 8). La dérogation d'heure limite se dépense (décision 10) :
 * c'est le seul couple « la dérogation se dépense, la surtaxe non ».
 */
export function backorderPolicyOf(
  replayed: RevisedFrom,
  promotionBuyerKind?: PromotionBuyerKind,
): DraftPolicy {
  return {
    deadlineWaiver: "consider",
    lateFee: "waive",
    offeredDelivery: true,
    replayed,
    windowRequester: null,
    // Le public des promotions de l'origine : le reliquat la prolonge (S3).
    ...(promotionBuyerKind === undefined ? {} : { promotionBuyerKind }),
  };
}

/** Un reliquat de pro, relu sans verrou, et la société que sa saisie porte. */
export interface LoadedBackorder {
  readonly backorder: Backorder;
  /** La société du reliquat : celle de l'origine, que la saisie exige. */
  readonly companyId: string;
}

/**
 * Relit le reliquat, sans verrou ni jugement de son état : un double clic
 * après la transformation doit retrouver sa commande, pas un refus.
 *
 * @throws {BackorderNotFoundError} reliquat inconnu.
 * @throws {ParticularBackorderNotConvertibleError} reliquat sans société.
 */
export async function loadBackorder(
  backorders: Pick<BackorderRepository, "load">,
  backorderId: string,
): Promise<LoadedBackorder> {
  const backorder = await backorders.load(backorderId);
  if (backorder === null) {
    throw new BackorderNotFoundError(backorderId);
  }
  const { companyId } = backorder;
  if (companyId === null) {
    throw new ParticularBackorderNotConvertibleError();
  }
  return { backorder, companyId };
}

/** Le prix d'origine d'un reliquat ouvert, et la politique qui le rejoue. */
export interface BackorderPricing {
  readonly origin: BackorderOriginReplay;
  readonly policy: DraftPolicy;
}

/**
 * Refuse un reliquat fermé, puis relit le prix de son origine et construit
 * la politique qui le rejoue. Partagé par la transformation et son
 * estimation : elles composent la même commande.
 *
 * @throws {BackorderClosedError} déjà transformé ou abandonné.
 * @throws {BackorderOriginNotFoundError} commande d'origine introuvable.
 */
export async function backorderPricingOf(
  replays: BackorderReplayReader,
  backorder: Backorder,
): Promise<BackorderPricing> {
  backorder.ensureOpen();
  return backorderPricingFrom(backorder, await backorderOriginOf(replays, backorder));
}

/**
 * Relit la commande d'origine d'un reliquat, sans juger son état : la saisie
 * en reprend les options avant de sceller son intention.
 *
 * @throws {BackorderOriginNotFoundError} commande d'origine introuvable.
 */
export async function backorderOriginOf(
  replays: BackorderReplayReader,
  backorder: Backorder,
): Promise<BackorderOriginReplay> {
  const origin = await replays.replayOf(backorder.originOrderId);
  if (origin === null) {
    throw new BackorderOriginNotFoundError(backorder.originOrderId);
  }
  return origin;
}

/**
 * {@link backorderPricingOf} sur une origine déjà relue.
 *
 * @throws {BackorderClosedError} déjà transformé ou abandonné.
 */
export function backorderPricingFrom(
  backorder: Backorder,
  origin: BackorderOriginReplay,
): BackorderPricing {
  backorder.ensureOpen();
  return {
    origin,
    policy: backorderPolicyOf(
      backorderReplayOf(origin, backorder.lines),
      origin.promotionBuyerKind,
    ),
  };
}

/**
 * Les lignes de la saisie, garnies par le reliquat : ses quantités (des
 * grammes au poids), son unité, et les options de la ligne d'origine
 * plafonnées à ce qui reste (`backorderOptionChoicesOf`). Une ligne sans
 * option n'écrit pas le champ : l'intention d'avant les options est la même.
 *
 * `gift` : le cadeau que l'origine range à part. Sa part du reste n'est pas une
 * demande du client ; `backorderReplayOf` la porte.
 */
export function backorderLinesOf(
  backorder: Pick<Backorder, "lines">,
  origin: readonly OriginOptionedLine[],
  gift?: OrderGiftLine,
): readonly BackorderEntryLine[] {
  return sharedRemainderOf(backorder.lines, gift ?? null).paid.map((line) => {
    const optionChoices = backorderOptionChoicesOf(origin, line);
    return {
      sku: line.sku,
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      ...(optionChoices.length === 0 ? {} : { optionChoices: [...optionChoices] }),
    };
  });
}

/** Une ligne de saisie issue d'un reliquat. */
export interface BackorderEntryLine {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: "piece" | "weight";
  readonly optionChoices?: { group: string; choice: string; quantity: number }[];
}

/**
 * Le corps de la saisie de l'équipe, garni par le reliquat : sa société et
 * ses lignes ({@link backorderLinesOf}), options de l'origine comprises.
 */
export function backorderEntryOf<T extends object>(
  backorder: Backorder,
  companyId: string,
  body: T,
  origin: readonly OriginOptionedLine[],
  gift?: OrderGiftLine,
): T & Pick<AdminPlaceOrderPayload & AdminOrderEstimatePayload, "companyId" | "lines"> {
  return {
    ...body,
    companyId,
    lines: [...backorderLinesOf(backorder, origin, gift)],
  };
}
