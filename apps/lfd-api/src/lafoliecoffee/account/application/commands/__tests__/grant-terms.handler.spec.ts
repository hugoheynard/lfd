import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { GrantTermsCommand } from "../grant-terms.command.js";
import { GrantTermsHandler } from "../grant-terms.handler.js";
import { RecordingAccountPaymentOpening } from "./account-payment-doubles.js";
import { InMemoryCompanies } from "./member-acts-doubles.js";

function world(refusal: Error | null = null) {
  const payments = new RecordingAccountPaymentOpening(refusal);
  const events = new RecordingPublisher();
  const handler = new GrantTermsHandler(
    new InMemoryCompanies(),
    payments,
    events,
    new DirectUnitOfWork(),
    new FixedClock(new Date(0)),
  );
  return { payments, events, handler };
}

const grant = (means: "bank_transfer" | "sepa_debit" | null) =>
  new GrantTermsCommand("c1", ["monthly"], "staff_1", means);

describe("GrantTermsHandler — accorder, c'est dire comment le client règle", () => {
  it("transmet le moyen avec l'accord, et l'absence de moyen à un nouvel accord", async () => {
    const chosen = world();
    await chosen.handler.execute(grant("bank_transfer"));
    expect(chosen.payments.opened).toEqual([{ payerId: "c1", means: "bank_transfer" }]);

    // `null` se transmet : c'est la comptabilité qui sait si un moyen est déjà choisi.
    const silent = world();
    await silent.handler.execute(grant(null));
    expect(silent.payments.opened).toEqual([{ payerId: "c1", means: null }]);
  });

  it("sur un accord inchangé, un moyen redit est jugé ; sans moyen, rien ne part", async () => {
    const { handler, payments, events } = world();
    await handler.execute(grant("sepa_debit"));
    await handler.execute(grant("sepa_debit"));
    await handler.execute(grant(null));

    expect(payments.opened).toHaveLength(2);
    expect(events.factTypes()).toEqual(["company.payment_terms_granted"]);
  });

  it("retirer l'accord ne demande aucun moyen", async () => {
    const { handler, payments } = world();
    await handler.execute(grant("sepa_debit"));
    await handler.execute(new GrantTermsCommand("c1", [], "staff_1", null));
    expect(payments.opened).toHaveLength(1);
  });

  it("laisse remonter le refus du moyen : la transaction annule l'accord avec lui", async () => {
    const refused = new Error("moyen refusé");
    await expect(world(refused).handler.execute(grant("bank_transfer"))).rejects.toBe(refused);
  });
});
