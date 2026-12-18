import type { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import type { IdGenerator } from "../../../platform/id/id-generator.js";
import type { Clock } from "../../../platform/time/clock.js";
import { pendingOf, type BillingGesture } from "../domain/entities/billing-gesture.js";
import type {
  PayerBillingModeHistory,
  PayerModeChange,
  PayerOpening,
} from "../domain/entities/payer-billing-mode-history.js";
import { PayerBillingModeChangedEvent } from "../domain/events/billing-mode.events.js";
import type { BillingModeDatesReader } from "../domain/ports/billing-mode-dates.reader.js";
import type { PrintableIdentity } from "../../../legal-entities/channels/readings/printable-identity.js";
import type { PayerChangeLock } from "../domain/ports/payer-change-lock.js";
import type { PayerCardInvoicingReader } from "../domain/ports/payer-card-invoicing.reader.js";
import type { PayerCollectionMeansReader } from "../domain/ports/payer-collection-means.reader.js";
import type { PayerBillingModeRepository } from "../domain/ports/payer-billing-mode.repository.js";
import type { PayerOrderHistoryReader } from "../domain/ports/payer-order-history.reader.js";
import type { PayerStandingReader } from "../domain/ports/payer-standing.reader.js";
import type { ModeTimelines } from "../domain/services/payer-timeline.js";
import { requireBillingPayer } from "../domain/services/billing-payer-guard.js";
import { billingModeOf, type BillingMode } from "../domain/value-objects/billing-mode.js";
import { identityOrFail } from "./legal-entity-support.js";

/** Les ports d'un geste sur le mode d'un payeur — ceux des deux handlers qui le posent. */
export interface PayerModeGesturePorts {
  readonly entities: PrintableIdentity;
  readonly standings: PayerStandingReader;
  readonly modeDates: BillingModeDatesReader;
  readonly payerModes: PayerBillingModeRepository;
  readonly orderHistory: PayerOrderHistoryReader;
  /** Le moyen du payeur : un moyen programmé bloque le mode (K1). */
  readonly payerMeans: PayerCollectionMeansReader;
  /** La facture carte du payeur : un réglage programmé bloque le mode (§ 3.2). */
  readonly payerCardInvoicing: PayerCardInvoicingReader;
  readonly lock: PayerChangeLock;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly events: DomainEventPublisher;
  readonly uow: UnitOfWork;
}

/** Ce que le geste demande : quel payeur, chez quelle entité, quel mode, par qui. */
export interface PayerModeGestureInput {
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
  readonly mode: string;
  readonly staffId: string;
}

/** La méthode de l'agrégat qui décide — `change` ou `chooseFirst`. */
export type PayerModeDecision = (
  history: PayerBillingModeHistory,
  mode: BillingMode,
  gesture: BillingGesture,
  modes: ModeTimelines,
  payer: PayerOpening,
) => PayerModeChange | null;

/**
 * Pose le mode d'un payeur. Le domaine juge qu'il est un payeur
 * (`requireBillingPayer`), puis l'agrégat décide par `decide` ; un `null`
 * n'écrit rien et ne journalise rien. Sinon l'historique et le fait
 * `payer.billing_mode_changed` partent dans la même transaction.
 *
 * Sous le verrou du payeur (K11), pris AVANT de lire l'historique du mode,
 * celui du moyen et celui de la facture carte : un geste simultané attend,
 * puis lit ce mode programmé (K1, un seul changement en attente, mode et
 * moyen confondus ; le réglage carte refuse de même un mode programmé).
 */
export async function applyPayerModeGesture(
  ports: PayerModeGesturePorts,
  input: PayerModeGestureInput,
  decide: PayerModeDecision,
): Promise<void> {
  const mode = billingModeOf(input.mode);
  const entity = await identityOrFail(ports.entities, input.legalEntityId);
  const at = ports.clock.now();
  const payer = requireBillingPayer(
    input.payerCompanyId,
    await ports.standings.standingOf(input.payerCompanyId, at),
    at,
  );
  await ports.uow.run(async () => {
    await ports.lock.lock(payer.id);
    const history = await ports.payerModes.load(entity.id, payer);
    const modes = await ports.modeDates.timelinesOf(entity.id);
    const means = pendingOf(await ports.payerMeans.entriesOf(entity.id, payer.id), at);
    const card = pendingOf(await ports.payerCardInvoicing.entriesOf(entity.id, payer.id), at);
    const change = decide(
      history,
      mode,
      { segmentId: ports.ids.next(), at, staffId: input.staffId },
      modes,
      {
        opening: !(await ports.orderHistory.hasEverOrdered(payer.id)),
        pendingMeans:
          means === null ? null : { means: means.means, effectiveFrom: means.effectiveFrom },
        pendingCardInvoicing:
          card === null ? null : { grouping: card.grouping, effectiveFrom: card.effectiveFrom },
      },
    );
    if (change === null) {
      return;
    }
    await ports.payerModes.save(history);
    await ports.events.publishTraced(
      new PayerBillingModeChangedEvent(payer, { id: entity.id, name: entity.name }, at, change),
    );
  });
}
