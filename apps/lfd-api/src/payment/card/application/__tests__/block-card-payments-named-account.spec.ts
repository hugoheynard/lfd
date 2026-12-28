import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { RegisteredSubjectSettlements } from "../../../channels/subjects/index.js";
import { CardPayment } from "../../domain/entities/card-payment.js";
import {
  CardAccountNotLinkedToEntityError,
  CardAccountNotReadyError,
} from "../../domain/errors/card-account-entity-errors.js";
import { PaymentAccount } from "../../domain/value-objects/payment-account.js";
import { PaymentSubject } from "../../domain/value-objects/payment-subject.js";
import { BlockCardPayments } from "../block-card-payments.js";
import { IntentOutcomeRecorder } from "../intent-outcome-recorder.js";
import { orderAccountChoice } from "./card-account-choice-doubles.js";
import { inMemoryCustomerResolution } from "./card-customer-doubles.js";
import {
  InMemoryCardPayments,
  RecordingCardProvider,
  RecordingDurable,
  StaticCardProviders,
  TestSubjectSettlement,
  Timeline,
} from "./card-payment-doubles.js";
import { RecordingLinkPaymentNotice } from "./recording-link-payment-notice.js";

/** L'instant de l'horloge doublée — rien ne le compare à l'heure réelle. */
const NOW = new Date("2030-01-10T09:00:00.000Z");
const ARCS = "le-arcs";
const VAL = "le-val";
const EVENT_ORDER = { type: "folie_event_order", id: "fe_1" };

const LABEL = {
  description: "Folie Events · E-12 · C-3",
  metadata: { app: "folie_event", kind: "tickets" },
};

function harness(ready = true) {
  const timeline = new Timeline();
  const repo = new InMemoryCardPayments(timeline);
  const provider = new RecordingCardProvider("pk_live_x");
  const providers = new StaticCardProviders(new Map(ready ? [["lfc-stripe", provider]] : []));
  const clock = new FixedClock(NOW);
  const payments = new BlockCardPayments(
    orderAccountChoice(providers, repo, { [ARCS]: ["lfc-stripe"] }),
    providers,
    repo,
    new FixedIdGenerator("pay"),
    clock,
    new DirectUnitOfWork(),
    new IntentOutcomeRecorder(
      repo,
      new RegisteredSubjectSettlements([new TestSubjectSettlement(timeline)]),
      new RecordingDurable(timeline),
      clock,
      new RecordingLinkPaymentNotice(timeline),
    ),
    inMemoryCustomerResolution(clock).resolution,
  );
  return { repo, provider, payments };
}

describe("BlockCardPayments — un compte nommé pour la société qui vend", () => {
  it("prépare l'intention sur le compte nommé, sans défaut pour le type", async () => {
    const { payments, provider } = harness();

    const preparation = await payments.prepare("folie_event_order", 1_500, ARCS, LABEL, {
      account: "lfc-stripe",
      legalEntityId: ARCS,
    });

    expect(preparation.prepared).toEqual({
      account: "lfc-stripe",
      providerRef: "pi_new",
      amountCents: 1_500,
    });
    expect(provider.calls).toEqual([`createIntent:1500:eur:${ARCS}`]);
  });

  it("refuse un compte non rattaché à la société, avant tout appel au prestataire", async () => {
    const { payments, provider } = harness();

    await expect(
      payments.prepare("order", 1_500, VAL, LABEL, { account: "lfc-stripe", legalEntityId: VAL }),
    ).rejects.toBeInstanceOf(CardAccountNotLinkedToEntityError);
    expect(provider.calls).toEqual([]);
  });

  it("refuse un compte rattaché dont les secrets manquent", async () => {
    const { payments } = harness(false);

    await expect(
      payments.prepare("folie_event_order", 1_500, ARCS, LABEL, {
        account: "lfc-stripe",
        legalEntityId: ARCS,
      }),
    ).rejects.toBeInstanceOf(CardAccountNotReadyError);
  });

  it("adopt relit le compte SUR LA LIGNE : une intention déjà rattachée rend sa ligne", async () => {
    const { payments, repo } = harness();
    repo.seed(
      CardPayment.attach({
        id: "pay_event",
        subject: PaymentSubject.of(EVENT_ORDER.type, EVENT_ORDER.id),
        account: PaymentAccount.of("lfc-stripe"),
        providerRef: "pi_event",
        role: "first",
        amountCents: 1_500,
        at: NOW,
      }),
    );

    await expect(payments.adopt(EVENT_ORDER, "pi_event", 1_500, "first", "pending")).resolves.toBe(
      "pay_event",
    );
  });
});
