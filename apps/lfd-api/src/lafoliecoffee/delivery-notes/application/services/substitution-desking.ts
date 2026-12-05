import type { SubstitutionReadPricing } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import {
  OncePerIntent,
  readIntentString,
  type IntentCodec,
} from "../../../../platform/intent/once-per-intent.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { OrderNotFoundError } from "../../../orders/domain/errors/order-errors.js";
import {
  OrderProgressForDeliveryNote,
  OrdersToReconcileDeliveryNotes,
} from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { DeliveredSupplementPlaced } from "../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import {
  DeliveredSupplementPlacing,
  type PreparedSupplement,
  type SupplementQuote,
} from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import {
  SubstitutionWithoutLinesError,
  SubstitutionSeenChangedError,
} from "../../domain/errors/substitution-errors.js";
import {
  SubstitutionDesk,
  type SubstitutionArticles,
  type SubstitutionPreview,
  type SubstitutionRequest,
} from "../../domain/ports/substitution.desk.js";
import { ensureDistinctReplacements, pairsOf } from "../../domain/services/substitution-lines.js";
import {
  sameSubstitutionSeen,
  type SubstitutionSeen,
} from "../../domain/services/substitution-outcome.js";
import { DeliveredCorrectionWriting } from "./delivered-correction-writing.js";
import { SubstitutionJudge, type JudgedSubstitution } from "./substitution-judge.js";
import { supplementOfferedValueOf } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import { withoutMoneyValueChangeOf } from "../../domain/services/without-money-value.js";

/** Nom stable du geste au registre des intentions. */
export const SUBSTITUTE_ARTICLE_GESTURE = "delivery-notes.substitute-article";

/** La fiche d'un aperçu : la saisie de l'équipe exige un auteur, qui ne change rien au prix. */
const PREVIEW_STAFF = "preview";

/** Le complément créé se range et se relit : un rejeu rend le même, sans le refaire. */
const SUBSTITUTION_REPLAY: IntentCodec<DeliveredSupplementPlaced> = {
  write: (placed) => ({
    supplementOrderId: placed.supplementOrderId,
    supplementOrderNumber: placed.supplementOrderNumber,
  }),
  read: (record, gesture) => ({
    supplementOrderId: readIntentString(record, "supplementOrderId", gesture),
    supplementOrderNumber: readIntentString(record, "supplementOrderNumber", gesture),
  }),
};

/**
 * L'implémentation de {@link SubstitutionDesk} (`le-pointage-et-les-rattrapages.md`, partie 7). Une seule intention, une seule unité : le remplaçant est
 * tarifé hors verrou, au jour de la passation de la commande ; puis, sous le
 * verrou de la ligne `orders`, la commande est relue, la correction et le
 * plafond recalculés, `seen` comparé avant toute écriture, et les deux
 * moitiés écrites — celles du livré corrigé (`DeliveredCorrectionWriting`)
 * et du complément (`DeliveredSupplementPlacing`), sans refaire leurs règles.
 *
 * L'ordre des écritures : la correction, le complément (commande, lien,
 * remise, bon né remis, solde), puis le bon d'origine et son solde. Le bon
 * d'origine se fige en dernier pour que sa version dise par quoi l'article a
 * été remplacé, sur le bon du complément déjà écrit.
 */
@Injectable()
export class SubstitutionDesking extends SubstitutionDesk {
  constructor(
    private readonly orders: OrderProgressForDeliveryNote,
    private readonly locks: OrdersToReconcileDeliveryNotes,
    private readonly judge: SubstitutionJudge,
    private readonly supplements: DeliveredSupplementPlacing,
    private readonly corrections: DeliveredCorrectionWriting,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  async preview(
    orderId: string,
    articles: SubstitutionArticles,
    pricing: SubstitutionReadPricing,
  ): Promise<SubstitutionPreview> {
    const order = await this.orders.progressOf(orderId);
    if (order === null) {
      throw new OrderNotFoundError(orderId);
    }
    try {
      // Avant la cotation : deux lignes du même remplaçant ne se tarifent pas en une.
      ensureDistinctReplacements(
        order.orderNumber,
        articles.lines.map((line) => line.replacement.sku),
      );
      const quote = await this.quoteOf(orderId, articles, PREVIEW_STAFF);
      // L'aperçu relit sans verrou : il n'écrit rien, le geste rejuge tout sous verrou.
      const prepared = await this.supplements.prepareLocked(quote);
      const { correction, outcome } = await this.judge.judge(order, articles, prepared, pricing);
      return {
        kind: "possible",
        seen: outcome.seen,
        noteNumber: correction.note.number,
        correctionLines: outcome.correction.lines,
        receivedOn: prepared.receivedOn,
        pricedAsOf: prepared.pricedAsOf,
        pricedToday: prepared.pricedToday === true,
        supplementLines: outcome.supplement.lines,
        discountCents: outcome.supplement.discountCents,
        totalAfterCents: outcome.totalAfterCents,
        withoutMoney: withoutMoneyValueChangeOf(
          correction.regime,
          outcome.correction,
          supplementOfferedValueOf(outcome.supplement)?.valueCents ?? 0,
        ),
      };
    } catch (refusal) {
      if (refusal instanceof BusinessError) {
        return { kind: "refused", code: refusal.code, message: refusal.message };
      }
      throw refusal;
    }
  }

  close(request: SubstitutionRequest): Promise<DeliveredSupplementPlaced> {
    return this.intents.runSealed(
      {
        actorId: request.intent.actorId,
        key: request.intent.key,
        gesture: SUBSTITUTE_ARTICLE_GESTURE,
        subject: intentSubject(request.orderId, ...subjectContentOf(request)),
      },
      SUBSTITUTION_REPLAY,
      (seal) => this.substitute(request, seal),
    );
  }

  private async substitute(
    request: SubstitutionRequest,
    seal: (placed: DeliveredSupplementPlaced) => Promise<void>,
  ): Promise<DeliveredSupplementPlaced> {
    const quote = await this.quoteOf(request.orderId, request.articles, request.staffUserId);
    return this.uow.run(async () => {
      const order = await this.locks.lockProgressOf(request.orderId);
      if (order === null) {
        throw new OrderNotFoundError(request.orderId);
      }
      const prepared = await this.supplements.prepareLocked(quote);
      const judged = await this.judge.judge(order, request.articles, prepared, request.pricing);
      if (!sameSubstitutionSeen(judged.outcome.seen, request.seen)) {
        throw new SubstitutionSeenChangedError(order.orderNumber);
      }
      const placed = await this.write(judged, prepared, request);
      await seal(placed);
      return placed;
    });
  }

  /** La correction, le complément qui la nomme, puis le bon d'origine et son solde. */
  private async write(
    judged: JudgedSubstitution,
    prepared: PreparedSupplement,
    request: SubstitutionRequest,
  ): Promise<DeliveredSupplementPlaced> {
    const { correction, outcome } = judged;
    if (outcome.replaced.length === 0) {
      throw new SubstitutionWithoutLinesError(correction.outcome.source.orderNumber);
    }
    const recorded = await this.corrections.record(correction, request);
    const placed = await this.supplements.placeLocked(prepared, outcome.supplement, {
      staffUserId: request.staffUserId,
      proposalId: request.proposalId,
      reasonCode: request.reasonCode,
      reason: request.reason,
      substitution: {
        pairs: pairsOf(outcome.replaced, request.articles),
        correctionId: recorded.id,
        ceilingCents: outcome.ceilingCents,
        pricing: request.pricing,
      },
    });
    await this.corrections.apply(correction, recorded, request);
    return placed;
  }

  /** Les remplaçants, tarifés hors verrou au jour de la passation de la commande : une ligne chacun. */
  private quoteOf(
    orderId: string,
    articles: SubstitutionArticles,
    staffUserId: string,
  ): Promise<SupplementQuote> {
    return this.supplements.quote(
      orderId,
      articles.lines.map(({ replacement }) => ({
        sku: replacement.sku,
        quantity: replacement.quantity,
        saleUnit: replacement.saleUnit,
      })),
      staffUserId,
    );
  }
}

/**
 * Ce que le sujet de l'intention empreinte. Une proposition rangée à une ligne
 * garde l'empreinte `{ replaced, replacement }` de cette forme ; une
 * proposition d'avant le choix du prix (`legacy_ceiling`) garde le sujet
 * d'alors — ni `pricing`, ni `seen.pricing`. Une validation reprise après le
 * déploiement retrouve ainsi son remplacement scellé au lieu d'être refusée
 * comme une autre demande.
 */
function subjectContentOf(request: SubstitutionRequest): readonly unknown[] {
  const legacy = request.pricing === "legacy_ceiling";
  return [
    request.singleStored ? legacyArticlesOf(request.articles) : request.articles,
    request.reasonCode,
    request.reason,
    request.staffUserId,
    request.proposalId,
    legacy ? legacySeenOf(request.seen) : request.seen,
    ...(legacy ? [] : [request.pricing]),
  ];
}

/** `seen` tel qu'une proposition d'avant le choix le rangeait, clé par clé, dans son ordre. */
function legacySeenOf(seen: SubstitutionSeen): Omit<SubstitutionSeen, "pricing"> {
  return {
    correction: seen.correction,
    supplement: seen.supplement,
    ceilingCents: seen.ceilingCents,
  };
}

/**
 * Les articles tels qu'une proposition à une ligne les empreintait : le
 * remplacé et le remplaçant à la racine, clé par clé, dans l'ordre du schéma.
 */
function legacyArticlesOf(articles: SubstitutionArticles): unknown {
  return articles.lines.map(({ replaced, replacement }) => ({
    replaced: { sku: replaced.sku, quantity: replaced.quantity },
    replacement: {
      sku: replacement.sku,
      quantity: replacement.quantity,
      saleUnit: replacement.saleUnit,
    },
  }))[0];
}
