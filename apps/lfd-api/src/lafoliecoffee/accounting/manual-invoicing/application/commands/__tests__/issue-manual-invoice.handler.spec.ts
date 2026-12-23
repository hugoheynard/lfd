import { BUYER } from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { InvoiceIssuanceBlockedError } from "../../../../domain/errors/invoice-issuance-blocked.error.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import {
  ManualInvoiceMixedActivitiesError,
  OfferedInvoiceAdjustmentError,
  OnAccountDirectDebitPayerError,
  OnAccountWithoutCompanyError,
  OneOffBuyerNotFoundError,
  RetailBuyerInManualInvoiceError,
  SundryCustomersCodeMissingError,
} from "../../../domain/errors/manual-invoice-issuance-errors.js";
import type { IssueManualInvoicePayload, OneOffBuyerPayload } from "@lfd/backoffice-contracts";
import { IssueManualInvoiceCommand } from "../issue-manual-invoice.command.js";
import {
  ARTICLE,
  ENTITY,
  EVENTS_ACTIVITY,
  NOW,
  TODAY,
  manualWorld,
} from "./manual-invoice-doubles.js";

const LINE = {
  label: "Coffret",
  quantityThousandths: 2_000,
  unitPriceMillicents: 2_000_000,
  vatRate: 5.5,
};

function payload(overrides: Partial<IssueManualInvoicePayload> = {}): IssueManualInvoicePayload {
  return {
    legalEntityId: ENTITY,
    activityId: BTOB_SALES_ACTIVITY_ID,
    buyer: { kind: "company", companyId: BUYER.companyId },
    deliveredOn: TODAY,
    payment: { choice: "transfer" },
    entries: [{ kind: "line", line: LINE }],
    ...overrides,
  };
}

const PRO: OneOffBuyerPayload = {
  kind: "business",
  name: "Traiteur Martin SARL",
  legalForm: "SARL",
  siren: "732829320",
  vatNumber: "FR40732829320",
  addressLines: ["4 place du Marché", "73000 Chambéry"],
  countryCode: "FR",
  ledgerChoice: "own",
};

const PERSON: OneOffBuyerPayload = {
  kind: "person",
  name: "Jeanne Martin",
  addressLines: ["3 rue des Lilas", "73000 Chambéry"],
  countryCode: "FR",
  ledgerChoice: "common",
};

let intent = 0;
function command(body: IssueManualInvoicePayload): IssueManualInvoiceCommand {
  intent += 1;
  return new IssueManualInvoiceCommand(body, "staff_1", `intent_${String(intent)}`);
}

describe("IssueManualInvoiceHandler", () => {
  it("émet au virement pour un client, au délai de l'entité, et range l'activité de la pièce", async () => {
    const w = manualWorld();

    const id = await w.handler.execute(command(payload()));

    const [invoice] = w.invoices.inserted;
    const state = invoice?.toState();
    expect(state?.id).toBe(id);
    expect(state).toMatchObject({
      buyerKind: "company",
      issuedOn: TODAY,
      dueOn: "2027-01-10",
      paymentMeans: { code: "58" },
      nothingDue: false,
      issuingApplication: "lafoliecoffee",
      deliveryPeriod: { start: TODAY, end: TODAY },
    });
    expect(state?.vat.totalCents).toBe(4_220);
    expect(w.recorder.recorded).toEqual([
      { invoiceId: id, activityId: BTOB_SALES_ACTIVITY_ID, recordedAt: NOW },
    ]);
    expect(w.events.factTypes()).toEqual(["invoice.issued", "invoice.manually_issued"]);
  });

  it("prend l'échéance saisie, et la référence d'un article de la même activité", async () => {
    const w = manualWorld();

    await w.handler.execute(
      command(
        payload({
          payment: { choice: "transfer", dueOn: "2026-12-20" },
          entries: [{ kind: "line", line: { ...LINE, articleId: ARTICLE.id } }],
        }),
      ),
    );

    const state = w.invoices.inserted[0]?.toState();
    expect(state?.dueOn).toBe("2026-12-20");
    expect(state?.lines[0]).toMatchObject({ itemReference: ARTICLE.code });
  });

  it("fige une période de livraison saisie, du premier au dernier jour", async () => {
    const w = manualWorld();

    await w.handler.execute(
      command(payload({ deliveredOn: "2026-12-08", deliveredUntil: "2026-12-10" })),
    );

    expect(w.invoices.inserted[0]?.toState()).toMatchObject({
      deliveryPeriod: { start: "2026-12-08", end: "2026-12-10" },
    });
  });

  it("refuse une ligne d'article d'une autre activité, sans rien émettre", async () => {
    const w = manualWorld();

    await expect(
      w.handler.execute(
        command(
          payload({
            activityId: EVENTS_ACTIVITY,
            entries: [{ kind: "line", line: { ...LINE, articleId: ARTICLE.id } }],
          }),
        ),
      ),
    ).rejects.toBeInstanceOf(ManualInvoiceMixedActivitiesError);
    expect(w.invoices.inserted).toEqual([]);
  });

  it("crée un pro ponctuel et lui fige un code à lui, avec son SIREN", async () => {
    const w = manualWorld();

    await w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: PRO } })));

    const [created] = w.oneOffs.created;
    expect(created).toMatchObject({ kind: "business", siren: "732829320", ledgerChoice: "own" });
    expect(w.register.stored).toEqual([
      {
        payerCompanyId: created?.id,
        payerKind: "one_off",
        legalName: "Traiteur Martin SARL",
        siren: "732829320",
        code: "CTRAITEURMART",
      },
    ]);
    const state = w.invoices.inserted[0]?.toState();
    expect(state?.buyerKind).toBe("one_off_business");
    expect(state?.buyer).toMatchObject({ companyId: created?.id, siren: "732829320" });
  });

  it("reprend un ponctuel déjà saisi : le même payeur, le même code, rien de créé", async () => {
    const w = manualWorld();
    await w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: PRO } })));
    const oneOffBuyerId = w.oneOffs.created[0]?.id ?? "";

    await w.handler.execute(
      command(payload({ buyer: { kind: "one_off_existing", oneOffBuyerId } })),
    );

    expect(w.oneOffs.created).toHaveLength(1);
    expect(w.register.stored).toHaveLength(1);
    const payers = w.invoices.inserted.map((invoice) => invoice.toState().buyer.companyId);
    expect(payers).toEqual([oneOffBuyerId, oneOffBuyerId]);
    expect(w.invoices.inserted[1]?.toState().buyerKind).toBe("one_off_business");
  });

  it("refuse de reprendre un ponctuel inconnu, ou saisi pour une autre société", async () => {
    const w = manualWorld();
    await w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: PRO } })));
    const created = w.oneOffs.created[0];
    if (created === undefined) throw new Error("test : ponctuel non créé");
    w.oneOffs.created.push({ ...created, id: "oob_autre", legalEntityId: "le_autre" });

    for (const oneOffBuyerId of ["inconnu", "oob_autre"]) {
      await expect(
        w.handler.execute(command(payload({ buyer: { kind: "one_off_existing", oneOffBuyerId } }))),
      ).rejects.toThrow(OneOffBuyerNotFoundError);
    }
    expect(w.invoices.inserted).toHaveLength(1);
  });

  it("refuse de reprendre l'acheteur d'une vente à un particulier, déjà comptée", async () => {
    const w = manualWorld();
    await w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: PERSON } })));
    const created = w.oneOffs.created[0];
    if (created === undefined) throw new Error("test : ponctuel non créé");
    w.oneOffs.created.push({ ...created, id: "oob_retail", ledgerChoice: "retail" });

    await expect(
      w.handler.execute(
        command(payload({ buyer: { kind: "one_off_existing", oneOffBuyerId: "oob_retail" } })),
      ),
    ).rejects.toThrow(RetailBuyerInManualInvoiceError);
    expect(w.invoices.inserted).toHaveLength(1);
  });

  it("émet à un particulier « clients divers » sans SIREN, son pays en fin d'adresse", async () => {
    const w = manualWorld();

    await w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: PERSON } })));

    expect(w.register.stored).toEqual([]);
    const state = w.invoices.inserted[0]?.toState();
    expect(state?.buyerKind).toBe("one_off_person");
    expect(state?.buyer).toMatchObject({
      name: "Jeanne Martin",
      siren: "",
      vatNumber: "",
      billingAddressLines: ["3 rue des Lilas", "73000 Chambéry", "FR"],
    });
  });

  it("refuse « clients divers » quand l'entité n'en a pas réglé le code, sans créer l'acheteur", async () => {
    const w = manualWorld();
    w.settings.sundryCode = null;

    await expect(
      w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: PERSON } }))),
    ).rejects.toBeInstanceOf(SundryCustomersCodeMissingError);
    expect(w.oneOffs.created).toEqual([]);
    expect(w.invoices.inserted).toEqual([]);
  });

  it("refuse une SARL ponctuelle sans numéro de TVA par les refus de l'émission", async () => {
    const w = manualWorld();
    const proWithoutVat = { ...PRO, vatNumber: "" };

    await expect(
      w.handler.execute(command(payload({ buyer: { kind: "one_off", buyer: proWithoutVat } }))),
    ).rejects.toBeInstanceOf(InvoiceIssuanceBlockedError);
  });

  it("émet une facture offerte : lignes à leur prix, remisées à 100 %, rien à payer", async () => {
    const w = manualWorld();

    await w.handler.execute(command(payload({ payment: { choice: "offered" } })));

    const state = w.invoices.inserted[0]?.toState();
    expect(state).toMatchObject({
      nothingDue: true,
      dueOn: null,
      paymentMeans: null,
      deliveryPeriod: { start: TODAY, end: TODAY },
    });
    expect(state?.vat.totalCents).toBe(0);
    expect(state?.lines[0]).toMatchObject({
      grossUnitPriceMillicents: 2_000_000,
      unitPriceMillicents: 0,
      amountCents: 0,
    });
  });

  it("refuse une facture offerte qui porte une remise", async () => {
    const w = manualWorld();

    await expect(
      w.handler.execute(
        command(
          payload({
            payment: { choice: "offered" },
            documentDiscount: { kind: "percent", basisPoints: 500 },
          }),
        ),
      ),
    ).rejects.toBeInstanceOf(OfferedInvoiceAdjustmentError);
  });

  it("au compte : refuse un payeur au prélèvement, en disant de choisir le virement", async () => {
    const w = manualWorld();

    await expect(
      w.handler.execute(command(payload({ payment: { choice: "on_account" } }))),
    ).rejects.toBeInstanceOf(OnAccountDirectDebitPayerError);
  });

  it("au compte : un payeur au virement prend le 58 et le délai de virement de l'entité", async () => {
    const w = manualWorld();
    w.means.entries = [
      {
        id: "means_1",
        means: "bank_transfer",
        reason: "à sa demande",
        effectiveFrom: new Date(0),
        cancelledAt: null,
        createdAt: new Date(0),
        createdByStaffId: "staff_1",
        cancelledByStaffId: null,
      },
    ];

    await w.handler.execute(command(payload({ payment: { choice: "on_account" } })));

    expect(w.invoices.inserted[0]?.toState()).toMatchObject({
      paymentMeans: { code: "58" },
      dueOn: "2026-12-26",
    });
  });

  it("au compte : refuse un acheteur ponctuel", async () => {
    const w = manualWorld();

    await expect(
      w.handler.execute(
        command(
          payload({ buyer: { kind: "one_off", buyer: PRO }, payment: { choice: "on_account" } }),
        ),
      ),
    ).rejects.toBeInstanceOf(OnAccountWithoutCompanyError);
  });

  it("rejouée avec la même intention, rend la même facture sans en émettre une seconde", async () => {
    const w = manualWorld();
    const once = command(payload());

    const first = await w.handler.execute(once);
    const second = await w.handler.execute(once);

    expect(second).toBe(first);
    expect(w.invoices.inserted).toHaveLength(1);
  });
});
