import { CardPayment } from "../../domain/entities/card-payment.js";
import {
  CardAccountNotDeclaredError,
  CardAccountNotLinkedToEntityError,
  CardAccountNotReadyError,
} from "../../domain/errors/card-account-entity-errors.js";
import { NoCardAccountForSubjectTypeError } from "../../domain/errors/card-payment-errors.js";
import { PaymentAccount } from "../../domain/value-objects/payment-account.js";
import { PaymentSubject } from "../../domain/value-objects/payment-subject.js";
import { orderAccountChoice } from "./card-account-choice-doubles.js";
import {
  InMemoryCardPayments,
  RecordingCardProvider,
  StaticCardProviders,
} from "./card-payment-doubles.js";

/** L'instant des lignes doublées — rien ne le compare à l'heure réelle. */
const AT = new Date("2030-01-10T09:00:00.000Z");
const ARCS = "le-arcs";
const VAL = "le-val";

function choiceWith(options: {
  readonly ready: boolean;
  readonly payments?: InMemoryCardPayments;
}) {
  const provider = new RecordingCardProvider("pk_live_42");
  const providers = new StaticCardProviders(
    new Map(options.ready ? [["lfc-stripe", provider]] : []),
  );
  const choice = orderAccountChoice(providers, options.payments ?? new InMemoryCardPayments(), {
    [ARCS]: ["lfc-stripe"],
  });
  return { choice, provider };
}

describe("CardAccountChoice", () => {
  describe("par type de sujet — le chemin de La Folie Coffee, inchangé", () => {
    it("rend le compte par défaut du type", () => {
      const { choice, provider } = choiceWith({ ready: true });
      const chosen = choice.forSubjectType("order");
      expect(chosen.account.name).toBe("lfc-stripe");
      expect(chosen.provider).toBe(provider);
    });

    it("refuse un type sans défaut", () => {
      const { choice } = choiceWith({ ready: true });
      expect(() => choice.forSubjectType("folie_event_order")).toThrow(
        NoCardAccountForSubjectTypeError,
      );
    });
  });

  describe("un compte nommé pour une société", () => {
    it("rend le compte rattaché et prêt", async () => {
      const { choice, provider } = choiceWith({ ready: true });
      const chosen = await choice.named({ account: "lfc-stripe", legalEntityId: ARCS });
      expect(chosen.account.name).toBe("lfc-stripe");
      expect(chosen.provider).toBe(provider);
    });

    it("refuse un compte non rattaché à la société, en nommant le geste de sortie", async () => {
      const { choice } = choiceWith({ ready: true });
      const refused = choice.named({ account: "lfc-stripe", legalEntityId: VAL });
      await expect(refused).rejects.toBeInstanceOf(CardAccountNotLinkedToEntityError);
      await expect(refused).rejects.toThrow(/Rattachez le compte à la société/u);
    });

    it("refuse un compte rattaché mais sans ses secrets", async () => {
      const { choice } = choiceWith({ ready: false });
      await expect(
        choice.named({ account: "lfc-stripe", legalEntityId: ARCS }),
      ).rejects.toBeInstanceOf(CardAccountNotReadyError);
    });

    it("refuse un compte hors du registre", async () => {
      const { choice } = choiceWith({ ready: true });
      await expect(
        choice.named({ account: "le-arcs-stripe", legalEntityId: ARCS }),
      ).rejects.toBeInstanceOf(CardAccountNotDeclaredError);
    });
  });

  describe("après la ligne : le compte DE LA LIGNE", () => {
    function withEventLine(): InMemoryCardPayments {
      const payments = new InMemoryCardPayments();
      payments.seed(
        CardPayment.attach({
          id: "pay_1",
          subject: PaymentSubject.of("folie_event_order", "fe_1"),
          account: PaymentAccount.of("lfc-stripe"),
          providerRef: "pi_1",
          role: "first",
          amountCents: 1_500,
          at: AT,
        }),
      );
      return payments;
    }

    it("relit le compte de l'intention, sans défaut pour le type", async () => {
      const { choice } = choiceWith({ ready: true, payments: withEventLine() });
      const account = await choice.forIntent({ type: "folie_event_order", id: "fe_1" }, "pi_1");
      expect(account?.name).toBe("lfc-stripe");
    });

    it("ne prête pas la ligne d'un sujet à un autre", async () => {
      const { choice } = choiceWith({ ready: true, payments: withEventLine() });
      await expect(choice.forIntent({ type: "order", id: "fe_1" }, "pi_1")).resolves.toBeNull();
    });

    it("relit le compte du sujet sur sa ligne", async () => {
      const { choice } = choiceWith({ ready: true, payments: withEventLine() });
      const chosen = await choice.forSubject({ type: "folie_event_order", id: "fe_1" });
      expect(chosen.account.name).toBe("lfc-stripe");
    });
  });
});
