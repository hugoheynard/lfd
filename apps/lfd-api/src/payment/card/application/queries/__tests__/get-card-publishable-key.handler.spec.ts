import { GetCardPublishableKeyQuery } from "../../../../channels/requests/index.js";
import {
  CardAccountUnavailableError,
  NoCardAccountForSubjectTypeError,
} from "../../../domain/errors/card-payment-errors.js";
import { CardPayment } from "../../../domain/entities/card-payment.js";
import { PaymentAccount } from "../../../domain/value-objects/payment-account.js";
import { PaymentSubject } from "../../../domain/value-objects/payment-subject.js";
import { orderAccountChoice } from "../../__tests__/card-account-choice-doubles.js";
import {
  InMemoryCardPayments,
  RecordingCardProvider,
  StaticCardProviders,
} from "../../__tests__/card-payment-doubles.js";
import { GetCardPublishableKeyHandler } from "../get-card-publishable-key.handler.js";

/** L'instant de la ligne doublée — rien ne le compare à l'heure réelle. */
const AT = new Date("2030-01-10T09:00:00.000Z");

function handlerWith(
  instantiated: boolean,
  payments = new InMemoryCardPayments(),
): GetCardPublishableKeyHandler {
  const providers = new StaticCardProviders(
    new Map(instantiated ? [["lfc-stripe", new RecordingCardProvider("pk_live_42")]] : []),
  );
  return new GetCardPublishableKeyHandler(orderAccountChoice(providers, payments));
}

/** Une commande Folie Event, sans défaut de type, déjà rattachée à `lfc-stripe`. */
function eventOrderPayments(): InMemoryCardPayments {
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

describe("GetCardPublishableKeyHandler", () => {
  it("rend la clé publique du compte du type de sujet", async () => {
    await expect(handlerWith(true).execute(new GetCardPublishableKeyQuery("order"))).resolves.toBe(
      "pk_live_42",
    );
  });

  it("refuse un type sans compte", async () => {
    await expect(
      handlerWith(true).execute(new GetCardPublishableKeyQuery("mandate")),
    ).rejects.toBeInstanceOf(NoCardAccountForSubjectTypeError);
  });

  it("refuse un compte non configuré", async () => {
    await expect(
      handlerWith(false).execute(new GetCardPublishableKeyQuery("order")),
    ).rejects.toBeInstanceOf(CardAccountUnavailableError);
  });

  it("par sujet : rend la clé du compte de SA ligne, même sans défaut pour son type", async () => {
    await expect(
      handlerWith(true, eventOrderPayments()).execute(
        new GetCardPublishableKeyQuery("folie_event_order", "fe_1"),
      ),
    ).resolves.toBe("pk_live_42");
  });

  it("par sujet sans ligne : retombe sur le défaut du type", async () => {
    await expect(
      handlerWith(true).execute(new GetCardPublishableKeyQuery("order", "ord_9")),
    ).resolves.toBe("pk_live_42");
  });

  it("par sujet sans ligne ni défaut : refusé", async () => {
    await expect(
      handlerWith(true).execute(new GetCardPublishableKeyQuery("folie_event_order", "fe_9")),
    ).rejects.toBeInstanceOf(NoCardAccountForSubjectTypeError);
  });
});
