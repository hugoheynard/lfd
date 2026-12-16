import type { BillingFollow } from "../../ports/statement-billing.reader.js";
import {
  receivedOnOf,
  receivedOnOrDayOf,
  invoiceGroupKey,
  invoicePaymentMeansOf,
  ordersByPayer,
  planMonthlyInvoices,
  type InvoiceableOrder,
  type MandateContext,
} from "../monthly-invoicing.js";
import { ENTITY_ID, frozenOrder, mandate } from "./collection-fixtures.js";

/**
 * La facture du mois, sa partie pure (lot E4). Les dates sont le SUJET des
 * tests et ne sont comparées qu'entre elles : aucune horloge n'est lue.
 */

let seq = 0;
function bon(companyId: string, overrides: Partial<InvoiceableOrder> = {}): InvoiceableOrder {
  seq += 1;
  const orderNumber = `ORD-${String(seq).padStart(3, "0")}`;
  const placedAt = new Date("2026-09-15T08:00:00.000Z");
  return {
    orderId: `o${String(seq)}`,
    orderNumber,
    companyId,
    placedAt,
    receivedOn: "2026-09-16",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, placedAt),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...overrides,
  };
}

function unbillable(order: InvoiceableOrder): InvoiceableOrder {
  return { ...order, frozen: { ...order.frozen, lateFeeCents: 100, lateFeeVatRate: null } };
}

const CHALET_FOLLOWS_PRINCIPAL: BillingFollow = {
  companyId: "c_chalet",
  payerId: "c_principal",
  payerName: "Club Principal",
  validFrom: new Date("2026-08-01T00:00:00.000Z"),
  validTo: null,
};

/** Le principal sur son mandat ; le chalet sur le SIEN (forme 2), au nom du principal. */
const TWO_MANDATES: MandateContext = {
  legalEntityId: ENTITY_ID,
  follows: [CHALET_FOLLOWS_PRINCIPAL],
  mandates: [
    mandate("c_principal"),
    mandate("c_chalet", { debtorCompanyId: "c_principal", reference: "RUM-chalet" }),
  ],
  collectionForms: new Map([["c_chalet", "own_mandate_principal_iban" as const]]),
  collectionMeansOf: () => "sepa_debit",
};

const ONE_MANDATE: MandateContext = {
  ...TWO_MANDATES,
  mandates: [mandate("c_principal")],
  collectionForms: new Map(),
};

function plan(
  orders: readonly InvoiceableOrder[],
  context: MandateContext = ONE_MANDATE,
  already: ReadonlySet<string> = new Set(),
) {
  return planMonthlyInvoices(ordersByPayer(orders, context.follows), context, already);
}

describe("ordersByPayer — les bons par payeur légal", () => {
  it("le bon d'un site qui suit sa facturation va au principal (Q3)", () => {
    const chalet = bon("c_chalet");
    const principal = bon("c_principal");
    const port = bon("c_port");

    const payers = ordersByPayer([chalet, principal, port], [CHALET_FOLLOWS_PRINCIPAL]);

    expect(payers.map((payer) => [payer.payerId, payer.orders.map((o) => o.orderId)])).toEqual([
      ["c_principal", [chalet.orderId, principal.orderId]],
      ["c_port", [port.orderId]],
    ]);
  });

  it("le payeur copié à la passation l'emporte sur la résolution à date", () => {
    const copied = bon("c_chalet", { billedCompanyId: "c_port" });

    const payers = ordersByPayer([copied], [CHALET_FOLLOWS_PRINCIPAL]);

    expect(payers.map((payer) => payer.payerId)).toEqual(["c_port"]);
  });
});

describe("planMonthlyInvoices — une facture par payeur légal et par mandat (E4b)", () => {
  /**
   * Hugo, 2026-10-09 : « même automatique, pas de facture si pas de commande ».
   * Les payeurs naissent des bons du mois : un client sans commande n'est ni
   * facturé ni signalé, quelle que soit sa fiche (adresse, mandat).
   */
  it("sans aucun bon du mois : ni facture, ni payeur signalé", () => {
    const result = plan([]);

    expect(result.invoices).toEqual([]);
    expect(result.alreadyInvoiced).toEqual([]);
  });

  it("un payeur sur un seul mandat : une facture, sous ce mandat", () => {
    const chalet = bon("c_chalet");
    const principal = bon("c_principal");

    const { invoices } = plan([chalet, principal]);

    expect(
      invoices.map((i) => [i.payerId, i.mandate?.reference, i.billable.map((o) => o.orderId)]),
    ).toEqual([["c_principal", "RUM-c-principal", [chalet.orderId, principal.orderId]]]);
  });

  it("des bons sur deux mandats : deux factures, au même payeur légal", () => {
    const chalet = bon("c_chalet");
    const principal = bon("c_principal");
    const chaletAgain = bon("c_chalet");

    const { invoices } = plan([chalet, principal, chaletAgain], TWO_MANDATES);

    expect(
      invoices.map((i) => [i.payerId, i.mandate?.reference, i.billable.map((o) => o.orderId)]),
    ).toEqual([
      ["c_principal", "RUM-chalet", [chalet.orderId, chaletAgain.orderId]],
      ["c_principal", "RUM-c-principal", [principal.orderId]],
    ]);
  });

  it("l'ordre est déterministe : payeurs par premier bon, puis factures par premier bon", () => {
    const port = bon("c_port");
    const principal = bon("c_principal");
    const chalet = bon("c_chalet");
    const context = { ...TWO_MANDATES, mandates: [...TWO_MANDATES.mandates, mandate("c_port")] };

    const first = plan([port, principal, chalet], context).invoices;
    const again = plan([port, principal, chalet], context).invoices;

    const order = (invoices: typeof first) =>
      invoices.map((i) => invoiceGroupKey(i.payerId, i.mandate?.mandateId ?? null, null));
    expect(order(first)).toEqual([
      "c_port|m_c_port",
      "c_principal|m_c_principal",
      "c_principal|m_c_chalet",
    ]);
    expect(order(again)).toEqual(order(first));
  });

  it("les bons sans mandat effectif font leur propre facture, sans mandat", () => {
    const principal = bon("c_principal");
    const port = bon("c_port");

    const { invoices } = plan([principal, port]);

    expect(invoices.map((i) => [i.payerId, i.mandate])).toEqual([
      ["c_principal", ONE_MANDATE.mandates[0]],
      ["c_port", null],
    ]);
  });

  it("un mandat d'une autre entité ne compte pas : facture sans mandat", () => {
    const elsewhere = {
      ...ONE_MANDATE,
      mandates: [mandate("c_principal", { creditorId: "le_2" })],
    };

    const { invoices } = plan([bon("c_principal")], elsewhere);

    expect(invoices.map((i) => i.mandate)).toEqual([null]);
  });

  it("un bon non facturable est mis à part, dans la facture de SON mandat", () => {
    const good = bon("c_principal");
    const broken = unbillable(bon("c_chalet"));

    const { invoices } = plan([good, broken], TWO_MANDATES);

    expect(invoices.map((i) => [i.mandate?.reference, i.billable.length, i.unbillable])).toEqual([
      ["RUM-c-principal", 1, []],
      ["RUM-chalet", 0, [broken]],
    ]);
  });

  it("une facture déjà émise pour le mois n'est pas reprise ; l'autre mandat l'est", () => {
    const already = new Set([invoiceGroupKey("c_principal", "m_c_principal", null)]);

    const result = plan([bon("c_principal"), bon("c_chalet")], TWO_MANDATES, already);

    expect(result.invoices.map((i) => i.mandate?.reference)).toEqual(["RUM-chalet"]);
    expect(result.alreadyInvoiced).toEqual(["c_principal|m_c_principal"]);
  });
});

/**
 * Régression : un payeur sans mandat, mis au virement en cours de période,
 * recevait une facture sans IBAN ni moyen de paiement (2026-12-16).
 */
describe("un payeur mis au virement entre-temps", () => {
  function planned(overrides: Partial<MandateContext>) {
    const { invoices } = planMonthlyInvoices(
      [{ payerId: "c_port", orders: [bon("c_port")] }],
      {
        legalEntityId: ENTITY_ID,
        follows: [],
        mandates: [],
        collectionForms: new Map(),
        collectionMeansOf: () => "sepa_debit",
        ...overrides,
      },
      new Set(),
    );
    return invoices.map((invoice) => invoicePaymentMeansOf(invoice)?.code ?? null);
  }

  it("sans mandat : sa facture part au virement", () => {
    expect(planned({ currentMeansOf: () => "bank_transfer" })).toEqual(["58"]);
  });

  it("avec un mandat actif : la période reste prélevée", () => {
    expect(
      planned({ currentMeansOf: () => "bank_transfer", mandates: [mandate("c_port")] }),
    ).toEqual(["59"]);
  });

  it("un mandat actif chez une autre société suffit à ne rien changer", () => {
    expect(
      planned({
        currentMeansOf: () => "bank_transfer",
        mandates: [mandate("c_port", { creditorId: "le_autre" })],
      }),
    ).toEqual([null]);
  });

  it("resté au prélèvement, sans mandat : rien ne change, le mandat est à faire signer", () => {
    expect(planned({ currentMeansOf: () => "sepa_debit" })).toEqual([null]);
    expect(planned({})).toEqual([null]);
  });
});

describe("invoicePaymentMeansOf — le moyen de paiement figé (BG-16)", () => {
  it("prélèvement SEPA, sous le mandat de la facture", () => {
    expect(invoicePaymentMeansOf({ means: "sepa_debit", mandate: mandate("c_principal") })).toEqual(
      {
        code: "59",
        mandateReference: "RUM-c-principal",
      },
    );
  });

  it("rien sans mandat", () => {
    expect(invoicePaymentMeansOf({ means: "sepa_debit", mandate: null })).toBeNull();
  });

  it("une période au virement : le code du virement, distinct de « rien » (K10)", () => {
    expect(invoicePaymentMeansOf({ means: "bank_transfer", mandate: null })).toEqual({
      code: "58",
    });
  });
});

describe("planMonthlyInvoices — un payeur dont la période est au virement (K10)", () => {
  const TRANSFER: MandateContext = { ...TWO_MANDATES, collectionMeansOf: () => "bank_transfer" };

  it("UNE facture sans mandat, même si ses bons tombaient sur deux mandats", () => {
    const result = plan([bon("c_principal"), bon("c_chalet")], TRANSFER);

    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0]).toMatchObject({
      payerId: "c_principal",
      means: "bank_transfer",
      mandate: null,
    });
    expect(result.invoices[0]?.billable).toHaveLength(2);
  });

  it("sa clé est celle d'une facture sans mandat (K7)", () => {
    const already = new Set([invoiceGroupKey("c_principal", null, null)]);

    expect(plan([bon("c_principal")], TRANSFER, already).alreadyInvoiced).toEqual(["c_principal|"]);
  });
});

describe("receivedOnOf — la date de livraison réelle", () => {
  const handedOverAt = new Date("2026-09-30T21:30:00.000Z");

  it("jamais retiré : aucune date", () => {
    expect(receivedOnOf(null, [])).toBeNull();
  });

  it("au comptoir : le jour du retrait, à Paris", () => {
    // 23h30 à Paris : encore le 30, pas le 1er de l'heure UTC… ni le 30 UTC par hasard.
    expect(receivedOnOf({ handedOverAt, via: "scan", atDoor: false, afterTheFact: null }, [])).toBe(
      "2026-09-30",
    );
    expect(
      receivedOnOf(
        {
          handedOverAt: new Date("2026-09-30T22:30:00.000Z"),
          via: "scan",
          atDoor: false,
          afterTheFact: null,
        },
        [],
      ),
    ).toBe("2026-10-01");
  });

  it("à la porte : le jour de la tournée qui l'a livré", () => {
    const stop = {
      serviceDay: "2026-09-29",
      placedAt: new Date("2026-09-28T10:00:00.000Z"),
      departedAt: new Date("2026-09-29T05:00:00.000Z"),
      closedAt: new Date("2026-09-29T09:00:00.000Z"),
      broughtBackAt: null,
    };
    expect(
      receivedOnOf({ handedOverAt, via: "scan", atDoor: true, afterTheFact: null }, [stop]),
    ).toBe("2026-09-29");
  });
});

describe("receivedOnOrDayOf — une commande remise a toujours un jour", () => {
  /** 00h30 à Paris le 1er octobre — encore le 30 septembre en UTC. */
  const handedOverAt = new Date("2026-09-30T22:30:00.000Z");

  it("sans attestation de retrait : le jour de Paris de la remise", () => {
    expect(receivedOnOrDayOf(null, [], handedOverAt)).toBe("2026-10-01");
  });

  it("avec attestation : la règle de la facture, pas le repli", () => {
    const attested = { handedOverAt: new Date("2026-09-29T08:00:00.000Z"), via: "scan" as const };
    expect(
      receivedOnOrDayOf({ ...attested, atDoor: false, afterTheFact: null }, [], handedOverAt),
    ).toBe("2026-09-29");
  });
});

describe("planMonthlyInvoices — un bon remis mais pas soldé (plan E6c2, § 1)", () => {
  it("en attente de son reste : écarté de la facture et signalé, la facture part", () => {
    const sound = bon("c_principal");
    const waiting = bon("c_principal", { settlement: "awaiting_remainder" });

    const [invoice] = plan([sound, waiting]).invoices;

    expect(invoice?.billable.map((o) => o.orderId)).toEqual([sound.orderId]);
    expect(invoice?.unbillable.map((o) => o.orderId)).toEqual([waiting.orderId]);
  });

  it("remis sans solde (anomalie) : reste dans la facture, que le bloqueur arrête", () => {
    const broken = bon("c_principal", { settlement: "unsettled" });

    const [invoice] = plan([broken]).invoices;

    expect(invoice?.billable.map((o) => o.orderId)).toEqual([broken.orderId]);
  });
});

describe("planMonthlyInvoices — une facture par engagement budgétaire (P2, E4′)", () => {
  const ARMY_A = { number: "1300012345", serviceCode: "SERV-RH" };
  const ARMY_B = { number: "1300067890", serviceCode: "SERV-RH" };

  it("deux engagements dans la période : deux factures, chacune sous le sien", () => {
    const first = bon("c_principal", { budgetCommitment: ARMY_A });
    const second = bon("c_principal", { budgetCommitment: ARMY_A });
    const third = bon("c_principal", { budgetCommitment: ARMY_B });

    const { invoices } = plan([first, second, third]);

    expect(invoices.map((i) => [i.budgetCommitment, i.billable.map((o) => o.orderId)])).toEqual([
      [ARMY_A, [first.orderId, second.orderId]],
      [ARMY_B, [third.orderId]],
    ]);
  });

  it("même numéro, deux codes service : deux factures (une facture n'a qu'un BT-10)", () => {
    const rh = bon("c_principal", { budgetCommitment: ARMY_A });
    const log = bon("c_principal", { budgetCommitment: { ...ARMY_A, serviceCode: "SERV-LOG" } });

    expect(plan([rh, log]).invoices).toHaveLength(2);
  });

  it("une facture déjà émise sous un engagement ne bloque pas celle de l'autre", () => {
    const a = bon("c_principal", { budgetCommitment: ARMY_A });
    const b = bon("c_principal", { budgetCommitment: ARMY_B });
    const already = new Set([invoiceGroupKey("c_principal", "m_c_principal", ARMY_A)]);

    const result = plan([a, b], ONE_MANDATE, already);

    expect(result.invoices.map((i) => i.budgetCommitment)).toEqual([ARMY_B]);
    expect(result.alreadyInvoiced).toEqual([...already]);
  });

  /**
   * Non-régression du découpage d'un payeur privé : sans engagement, la clé
   * est celle d'avant P2 au caractère près, et les groupes sont ceux du
   * découpage par (payeur, mandat) seul.
   */
  it("un payeur privé : la clé et les groupes d'avant P2, inchangés", () => {
    const [chalet, principal, chaletAgain, port] = [
      bon("c_chalet"),
      bon("c_principal"),
      bon("c_chalet"),
      bon("c_port"),
    ];
    const context = { ...TWO_MANDATES, mandates: [...TWO_MANDATES.mandates, mandate("c_port")] };

    const { invoices } = plan([chalet, principal, chaletAgain, port], context);

    expect(invoiceGroupKey("c_port", "m_c_port", null)).toBe("c_port|m_c_port");
    expect(invoiceGroupKey("c_port", null, null)).toBe("c_port|");
    expect(invoiceGroupKey("c_port", null, { number: "", serviceCode: "" })).toBe("c_port|");
    expect(
      invoices.map((i) => [
        i.payerId,
        i.mandate?.reference,
        i.budgetCommitment,
        i.billable.map((o) => o.orderId),
      ]),
    ).toEqual([
      ["c_principal", "RUM-chalet", null, [chalet?.orderId, chaletAgain?.orderId]],
      ["c_principal", "RUM-c-principal", null, [principal?.orderId]],
      ["c_port", "RUM-c-port", null, [port?.orderId]],
    ]);
  });
});
