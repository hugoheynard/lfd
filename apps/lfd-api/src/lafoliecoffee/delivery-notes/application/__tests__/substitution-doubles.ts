import { roundToCents } from "@lfd/money";

import type { OrderLineInput } from "../../../orders/domain/value-objects/order-line.js";
import type { LineGesture } from "../../../orders/domain/services/price-line.js";
import {
  InMemoryGestureIntentLedger,
  inMemoryIntents,
} from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import {
  bread,
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { DeliveredSupplementPlaced } from "../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import {
  DeliveredSupplementPlacing,
  type PreparedSupplement,
  type SupplementPlacingRequest,
  type SupplementQuote,
} from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import type { SupplementRequestLine } from "../../../orders/supplement/domain/services/supplement-basis.js";
import type { SupplementOutcome } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import { SubstitutionDesking } from "../services/substitution-desking.js";
import { SubstitutionJudge } from "../services/substitution-judge.js";
import { correctionScene, HANDED_OVER_AT, RECEIVED_ON } from "./delivered-correction-doubles.js";

/**
 * **La scène du remplacement d'un article** (`le-pointage-et-les-rattrapages.md`, partie 7) : celle du livré corrigé — 10 croissants au compte, remis,
 * soldés —, le complément en double de son port, et une unité de travail qui
 * note où elle commence et finit. Tout ce qui se passe est noté dans `steps`.
 */

/** L'instant de la passation de la commande, celui du prix du remplaçant. */
export const PLACED_AT = new Date(500);

/** Une unité de travail qui note son début, sa fin, ou son abandon. */
export class RecordingUnitOfWork extends UnitOfWork {
  constructor(private readonly steps: string[]) {
    super();
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    this.steps.push("begin");
    try {
      const done = await work();
      this.steps.push("end");
      return done;
    } catch (error: unknown) {
      this.steps.push("abort");
      throw error;
    }
  }
}

/**
 * Le complément, tel que les commandes le publient : le remplaçant tarifé à
 * 2,00 € HT la pièce, TVA 5,5 % (ou au taux et au prix que le test pose), et
 * une écriture qui note sa demande — ou échoue, quand le test le dit.
 */
export class ScriptedSupplementPlacing extends DeliveredSupplementPlacing {
  readonly placed: SupplementPlacingRequest[] = [];
  readonly composed: SupplementOutcome[] = [];
  unitCents = 200;
  vatRate = 5.5;
  failure: Error | null = null;

  constructor(private readonly steps: string[]) {
    super();
  }

  quote(
    originOrderId: string,
    lines: readonly SupplementRequestLine[],
    staffUserId: string,
    gestures: ReadonlyMap<string, LineGesture> = new Map(),
  ): Promise<SupplementQuote> {
    this.steps.push(gestures.size === 0 ? "quote" : "quote-gesture");
    const priced = lines.map((line) =>
      gestured({ ...bread(line.quantity, this.unitCents, this.vatRate), sku: line.sku }, gestures),
    );
    return Promise.resolve({
      gestures,
      originOrderId,
      lines,
      staffUserId,
      pricing: supplementDraft(priced).pricing,
      basis: "base",
      pricedAsOf: PLACED_AT,
      pricedToday: false,
    });
  }

  prepareLocked(quote: SupplementQuote): Promise<PreparedSupplement> {
    this.steps.push("prepare");
    return Promise.resolve({
      record: { orderId: quote.originOrderId, orderNumber: "ORD-7", placedAt: PLACED_AT },
      handedOverAt: HANDED_OVER_AT,
      receivedOn: RECEIVED_ON,
      origin: SUPPLEMENT_ORIGIN,
      draft: { placedByStaffId: quote.staffUserId, pricing: quote.pricing },
      pricedAsOf: quote.pricedAsOf,
    });
  }

  placeLocked(
    _prepared: PreparedSupplement,
    outcome: SupplementOutcome,
    request: SupplementPlacingRequest,
  ): Promise<DeliveredSupplementPlaced> {
    this.steps.push("place");
    if (this.failure !== null) {
      return Promise.reject(this.failure);
    }
    this.placed.push(request);
    this.composed.push(outcome);
    return Promise.resolve({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
  }
}

/** Le guichet du remplacement sur la scène du livré corrigé ; `ledger` : le registre des intentions. */
export async function substitutionScene(ledger = new InMemoryGestureIntentLedger()) {
  const scene = await correctionScene();
  const steps: string[] = [];
  const placing = new ScriptedSupplementPlacing(steps);
  const desk = new SubstitutionDesking(
    scene.progress,
    scene.progress.scan,
    new SubstitutionJudge(scene.judge),
    placing,
    scene.writing,
    inMemoryIntents(ledger),
    new RecordingUnitOfWork(steps),
  );
  return { ...scene, steps, placing, ledger, substitution: desk };
}

/**
 * Une ligne réduite par son geste, avec sa trace : la chaîne est le prix de
 * la ligne, sans étage ; le pourcentage s'arrondit au centime comme la chaîne.
 */
function gestured(
  line: OrderLineInput,
  gestures: ReadonlyMap<string, LineGesture>,
): OrderLineInput {
  const gesture = gestures.get(line.sku);
  if (gesture === undefined) {
    return line;
  }
  const chain = line.unitPriceMillicents;
  const price =
    gesture.mode === "offered"
      ? 0
      : gesture.mode === "unit_price"
        ? gesture.value
        : roundToCents({
            num: BigInt(chain) * BigInt(FULL_BP - gesture.value),
            den: BigInt(FULL_BP),
          });
  return {
    ...line,
    unitPriceMillicents: price,
    pricing: {
      basePriceMillicents: chain,
      steps: [],
      floored: false,
      clampedToZero: false,
      floorDecision: null,
      commitment: null,
      rejected: [],
      gesture: {
        mode: gesture.mode,
        ...(gesture.mode === "offered" ? {} : { value: gesture.value }),
        chainUnitMillicents: chain,
        reasonCode: gesture.reasonCode,
      },
    },
  };
}

const FULL_BP = 10_000;
