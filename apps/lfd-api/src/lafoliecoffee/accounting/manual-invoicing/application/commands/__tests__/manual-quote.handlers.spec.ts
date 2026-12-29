import type { ManualQuotePayload, OneOffBuyerPayload } from "@lfd/backoffice-contracts";

import { BUYER } from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import {
  ManualQuoteClosedError,
  ManualQuoteExpiredError,
  ManualQuoteNotDraftError,
  ManualQuoteNoticeNoRecipientError,
  ManualQuoteSignedAfterDeclineError,
} from "../../../domain/errors/manual-quote-errors.js";
import { OnAccountWithoutCompanyError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import { MANUAL_QUOTE_NOTICE_REQUESTED } from "../../../domain/events/manual-quote-notice-requested.fact.js";
import { AttachSignedManualQuoteCommand } from "../attach-signed-manual-quote.command.js";
import { CreateManualQuoteCommand } from "../create-manual-quote.command.js";
import { DeclineManualQuoteCommand } from "../decline-manual-quote.command.js";
import { DuplicateManualQuoteCommand } from "../duplicate-manual-quote.command.js";
import { InvoiceManualQuoteCommand } from "../invoice-manual-quote.command.js";
import { ReviseManualQuoteCommand } from "../revise-manual-quote.command.js";
import { SendManualQuoteNoticeCommand } from "../send-manual-quote-notice.command.js";
import { SendManualQuoteCommand } from "../send-manual-quote.command.js";
import { ENTITY, NOW, TODAY } from "./manual-invoice-doubles.js";
import { quoteWorld } from "./manual-quote-doubles.js";

const DAY_MS = 86_400_000;
const STAFF = "staff_1";

function payload(overrides: Partial<ManualQuotePayload> = {}): ManualQuotePayload {
  return {
    legalEntityId: ENTITY,
    activityId: BTOB_SALES_ACTIVITY_ID,
    buyer: { kind: "company", companyId: BUYER.companyId },
    deliveredOn: TODAY,
    payment: { choice: "transfer" },
    entries: [
      {
        kind: "group",
        heading: "Buffet",
        lines: [
          {
            label: "Coffret",
            quantityThousandths: 3_000,
            unitPriceMillicents: 1_234_567,
            vatRate: 5.5,
          },
          { label: "Vin", quantityThousandths: 1_000, unitPriceMillicents: 999_999, vatRate: 20 },
        ],
        discount: { kind: "percent", basisPoints: 700 },
      },
    ],
    documentDiscount: { kind: "amount", value: 333 },
    deliveryCents: 1_250,
    ...overrides,
  };
}

const PERSON: OneOffBuyerPayload = {
  kind: "person",
  name: "Jeanne Martin",
  addressLines: ["3 rue des Lilas", "73000 Chambéry"],
  countryCode: "FR",
  email: "jeanne@example.test",
  ledgerChoice: "common",
};

let intent = 0;
const key = (): string => {
  intent += 1;
  return `intent_${String(intent)}`;
};

type World = ReturnType<typeof quoteWorld>;

async function sentQuote(w: World, body = payload()): Promise<string> {
  const id = await w.create.execute(new CreateManualQuoteCommand(body, STAFF, key()));
  await w.send.execute(new SendManualQuoteCommand(id, STAFF, key()));
  return id;
}

describe("le devis libre — ses gestes", () => {
  it("crée un brouillon numéroté, aux montants calculés, valable le délai de la société", async () => {
    const w = quoteWorld();

    const id = await w.create.execute(new CreateManualQuoteCommand(payload(), STAFF, key()));

    const quote = w.quotes.rows.get(id);
    expect(quote).toMatchObject({
      number: "DV-LFD-2026-000001",
      state: "draft",
      revision: 1,
      validUntil: "2027-01-10",
      buyer: { kind: "company", companyId: BUYER.companyId },
    });
    expect(quote?.amounts.vat.totalCents).toBeGreaterThan(0);
    expect(w.events.traced.map((event) => event.journalFact().type)).toContain(
      "manual_quote.created",
    );
  });

  it("crée l'acheteur ponctuel neuf avec le devis, et le garde comme ponctuel existant", async () => {
    const w = quoteWorld();

    const id = await w.create.execute(
      new CreateManualQuoteCommand(
        payload({ buyer: { kind: "one_off", buyer: PERSON } }),
        STAFF,
        key(),
      ),
    );

    const [created] = w.oneOffs.created;
    expect(created?.name).toBe("Jeanne Martin");
    expect(w.quotes.rows.get(id)?.buyer).toEqual({
      kind: "one_off_existing",
      oneOffBuyerId: created?.id,
    });
  });

  it("refuse « au compte » pour un ponctuel, dès le devis", async () => {
    const w = quoteWorld();

    await expect(
      w.create.execute(
        new CreateManualQuoteCommand(
          payload({ buyer: { kind: "one_off", buyer: PERSON }, payment: { choice: "on_account" } }),
          STAFF,
          key(),
        ),
      ),
    ).rejects.toBeInstanceOf(OnAccountWithoutCompanyError);
  });

  it("modifie un brouillon (révision suivante), refuse de modifier un devis envoyé", async () => {
    const w = quoteWorld();
    const id = await w.create.execute(new CreateManualQuoteCommand(payload(), STAFF, key()));

    await w.revise.execute(
      new ReviseManualQuoteCommand(id, payload({ deliveryCents: 2_000 }), STAFF, key()),
    );
    expect(w.quotes.rows.get(id)?.revision).toBe(2);

    await w.send.execute(new SendManualQuoteCommand(id, STAFF, key()));
    await expect(
      w.revise.execute(new ReviseManualQuoteCommand(id, payload(), STAFF, key())),
    ).rejects.toBeInstanceOf(ManualQuoteNotDraftError);
  });

  it("en envoi manuel, l'envoi ne demande pas l'e-mail ; « Envoyer le devis » le demande", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w, payload({ buyer: { kind: "one_off", buyer: PERSON } }));

    expect(w.durable.facts).toHaveLength(0);
    expect(w.quotes.rows.get(id)?.noticeRequestedAt).toBeNull();

    await w.sendNotice.execute(new SendManualQuoteNoticeCommand(id, STAFF, key()));
    expect(w.durable.facts.map((fact) => fact.type)).toEqual([MANUAL_QUOTE_NOTICE_REQUESTED]);
  });

  it("en envoi automatique, l'envoi demande l'e-mail du même geste", async () => {
    const w = quoteWorld();
    w.settings.noticeSending = "automatic";

    const id = await sentQuote(w);

    expect(w.quotes.rows.get(id)?.noticeRequestedAt).toEqual(NOW);
    expect(w.durable.facts.map((fact) => fact.type)).toEqual([MANUAL_QUOTE_NOTICE_REQUESTED]);
  });

  it("refuse « Envoyer le devis » sans personne à prévenir", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);

    await expect(
      w.sendNotice.execute(new SendManualQuoteNoticeCommand(id, STAFF, key())),
    ).rejects.toBeInstanceOf(ManualQuoteNoticeNoRecipientError);
  });

  it("facture le devis en recopiant ses montants, sans rien recalculer", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);
    // Le calcul ne doit plus être appelé : un article changé n'y changerait rien.
    w.preparation.prepare = () => Promise.reject(new TypeError("recalcul interdit"));

    const invoiceId = await w.invoice.execute(
      new InvoiceManualQuoteCommand(id, null, STAFF, key()),
    );

    const quote = w.quotes.rows.get(id);
    const [invoice] = w.invoices.inserted;
    expect(invoice?.toState().id).toBe(invoiceId);
    expect(invoice?.toState().vat).toEqual(quote?.amounts.vat);
    expect(quote).toMatchObject({ state: "invoiced", invoiceId });
  });

  it("refuse de facturer deux fois le même devis", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);
    await w.invoice.execute(new InvoiceManualQuoteCommand(id, null, STAFF, key()));

    await expect(
      w.invoice.execute(new InvoiceManualQuoteCommand(id, null, STAFF, key())),
    ).rejects.toBeInstanceOf(ManualQuoteClosedError);
    expect(w.invoices.inserted).toHaveLength(1);
  });

  it("passe un brouillon en facture, sans l'envoyer", async () => {
    const w = quoteWorld();
    const id = await w.create.execute(new CreateManualQuoteCommand(payload(), STAFF, key()));

    const invoiceId = await w.invoice.execute(
      new InvoiceManualQuoteCommand(id, null, STAFF, key()),
    );

    expect(w.quotes.rows.get(id)).toMatchObject({
      state: "invoiced",
      invoiceId,
      noticeRequestedAt: null,
    });
  });

  it("refuse de facturer un devis expiré, sans prendre de numéro de facture", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);
    w.clock.set(new Date(NOW.getTime() + 40 * DAY_MS));

    await expect(
      w.invoice.execute(new InvoiceManualQuoteCommand(id, null, STAFF, key())),
    ).rejects.toBeInstanceOf(ManualQuoteExpiredError);
    expect(w.invoices.inserted).toHaveLength(0);
  });

  it("refuse un devis : état final, qui ne se facture plus", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);

    await w.decline.execute(new DeclineManualQuoteCommand(id, "Trop cher", STAFF, key()));

    expect(w.quotes.rows.get(id)).toMatchObject({ state: "declined", declineReason: "Trop cher" });
    await expect(
      w.invoice.execute(new InvoiceManualQuoteCommand(id, null, STAFF, key())),
    ).rejects.toBeInstanceOf(ManualQuoteClosedError);
  });

  it("range le devis signé, puis garde l'ancien exemplaire quand on le remplace", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);
    const pdf = Buffer.from("%PDF-1.4 signé");
    await w.attachSigned.execute(
      new AttachSignedManualQuoteCommand(id, "signe.pdf", pdf, STAFF, key()),
    );
    await w.attachSigned.execute(
      new AttachSignedManualQuoteCommand(id, "mieux.pdf", pdf, STAFF, key()),
    );

    expect(w.kept.objects.size).toBe(2);
    const signed = w.quotes.rows.get(id)?.signed;
    expect(signed).toMatchObject({ fileName: "mieux.pdf", contentType: "application/pdf" });
    expect(signed?.key).toBe(w.kept.saved.at(-1));
  });

  it("ne range rien d'un devis refusé, ni d'un fichier qui n'est ni PDF ni photo", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);
    await expect(
      w.attachSigned.execute(
        new AttachSignedManualQuoteCommand(id, "devis.pdf", Buffer.from("PK.."), STAFF, key()),
      ),
    ).rejects.toMatchObject({ code: "storage.document.invalid" });
    await w.decline.execute(new DeclineManualQuoteCommand(id, "Trop cher", STAFF, key()));
    await expect(
      w.attachSigned.execute(
        new AttachSignedManualQuoteCommand(id, "a.pdf", Buffer.from("%PDF-"), STAFF, key()),
      ),
    ).rejects.toBeInstanceOf(ManualQuoteSignedAfterDeclineError);
    expect(w.kept.saved).toHaveLength(0);
  });

  it("duplique un devis expiré en un brouillon neuf, numéroté et revalidé", async () => {
    const w = quoteWorld();
    const id = await sentQuote(w);
    w.clock.set(new Date(NOW.getTime() + 40 * DAY_MS));

    const copy = await w.duplicate.execute(new DuplicateManualQuoteCommand(id, STAFF, key()));

    expect(w.quotes.rows.get(copy)).toMatchObject({
      number: "DV-LFD-2027-000002",
      state: "draft",
      duplicatedFromId: id,
      validUntil: "2027-02-19",
    });
  });
});
