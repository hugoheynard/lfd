import type { InvoiceVatBreakdown } from "@lfd/money";

import { renderFacturXml } from "../../../../documents/domain/services/facturx-xml.js";
import { facturXArithmeticViolations } from "../../../../documents/domain/services/facturx-arithmetic.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { Invoice } from "../../entities/invoice.js";
import { issueInput } from "../../entities/__tests__/invoice-fixtures.js";
import { standaloneInput } from "../../entities/__tests__/invoice-standalone-fixtures.js";
import {
  InvalidCreditNoteError,
  CreditNoteExceedsInvoiceError,
} from "../../errors/invoice-errors.js";
import { StandaloneCreditNoteRefusedError } from "../../errors/standalone-credit-note-errors.js";
import {
  standaloneCreditNoteBodyOf,
  type StandaloneCreditAmount,
} from "../standalone-credit-note.js";

/**
 * **L'avoir d'une facture sans bon** (`plan-facture-libre.md`, § 2.6 bis) : la
 * facture des fixtures porte deux taux, des remises de ligne et de groupe,
 * une remise de document et une livraison au taux de 20 %. Les dates ne sont
 * comparées qu'entre elles.
 */

const INVOICE = Invoice.issueStandalone(standaloneInput());
const STATE = INVOICE.toState();
const TOTAL = STATE.vat.totalCents;
let rank = 1;

/** Émet l'avoir que la ventilation rend, au numéro suivant. */
function credit(amount: StandaloneCreditAmount, prior: readonly Invoice[] = []): Invoice {
  rank += 1;
  const body = standaloneCreditNoteBodyOf(
    STATE,
    prior.map((note) => note.toState()),
    amount,
  );
  return Invoice.standaloneCreditNote({
    id: `cn_${String(rank)}`,
    number: InvoiceNumber.compose("LFD", 2026, rank),
    issuedOn: STATE.issuedOn,
    corrected: INVOICE,
    priorCreditNotes: prior,
    ...body,
    reason: "Coffrets cassés à la livraison",
  });
}

function baseOf(vat: InvoiceVatBreakdown, rate: number): number {
  return vat.categories.find((category) => category.rate === rate)?.taxableBaseCents ?? 0;
}

function caught(run: () => unknown): unknown {
  try {
    run();
    return null;
  } catch (error: unknown) {
    return error;
  }
}

function refusalOf(run: () => unknown): string | null {
  const error = caught(run);
  return error instanceof StandaloneCreditNoteRefusedError ? error.refusal : null;
}

describe("standaloneCreditNoteBodyOf — l'avoir d'une facture libre", () => {
  it("l'avoir total d'une facture entière la reprend à l'identique : lignes, remises, frais", () => {
    const note = credit({ kind: "total" }).toState();

    expect(note.lines).toEqual(STATE.lines);
    expect(note.vat).toEqual(STATE.vat);
    expect(note.bodyVersion === 3 && STATE.bodyVersion === 3).toBe(true);
    if (note.bodyVersion === 3 && STATE.bodyVersion === 3) {
      expect(note.allowanceChargeReasons).toEqual(STATE.allowanceChargeReasons);
      expect(note.deliveryPeriod).toBeUndefined();
      expect(note.creditReason).toBe("Coffrets cassés à la livraison");
    }
    expect(note).toMatchObject({
      type: "381",
      correctedInvoiceNumber: STATE.number,
      dueOn: null,
      paymentMeans: null,
    });
  });

  it("un montant égal au TTC d'une facture entière est l'avoir total", () => {
    expect(credit({ kind: "amount", amountCents: TOTAL }).toState().lines).toEqual(STATE.lines);
  });

  it("ventile un montant au prorata des bases de chaque taux, remise et livraison comprises", () => {
    const amount = 1_000;
    const note = credit({ kind: "amount", amountCents: amount }).toState();

    expect(note.vat.totalCents).toBe(amount);
    expect(note.lines.map((line) => line.vatRate)).toEqual([5.5, 20]);
    // Le TTC de chaque taux, au prorata du TTC de la facture sur ce taux, au centime près.
    for (const category of note.vat.categories) {
      const invoiced = STATE.vat.categories.find((c) => c.rate === category.rate);
      const invoicedTtc = (invoiced?.taxableBaseCents ?? 0) + (invoiced?.vatCents ?? 0);
      const share = category.taxableBaseCents + category.vatCents;
      expect(Math.abs(share - (amount * invoicedTtc) / TOTAL)).toBeLessThanOrEqual(1);
    }
    expect(note.vat.allowancesCents).toBe(0);
    expect(note.vat.chargesCents).toBe(0);
  });

  it("le total après un avoir partiel solde exactement le reste, taux par taux", () => {
    const first = credit({ kind: "amount", amountCents: 1_001 });
    const rest = credit({ kind: "total" }, [first]).toState().vat;
    const firstVat = first.toState().vat;

    for (const rate of [5.5, 20]) {
      expect(baseOf(firstVat, rate) + baseOf(rest, rate)).toBe(baseOf(STATE.vat, rate));
    }
    expect(firstVat.totalCents + rest.totalCents).toBe(TOTAL);
  });

  it("refuse au-delà de ce qui reste après les avoirs précédents, en disant le reste", () => {
    const first = credit({ kind: "amount", amountCents: TOTAL - 500 });

    const error = caught(() =>
      standaloneCreditNoteBodyOf(STATE, [first.toState()], { kind: "amount", amountCents: 501 }),
    );

    expect(error).toBeInstanceOf(StandaloneCreditNoteRefusedError);
    expect(error).toMatchObject({ refusal: "credit_exceeds_remaining", remainingCents: 500 });
  });

  it("refuse une facture déjà entièrement créditée, même pour « total »", () => {
    const all = credit({ kind: "total" });

    expect(
      refusalOf(() => standaloneCreditNoteBodyOf(STATE, [all.toState()], { kind: "total" })),
    ).toBe("credit_exceeds_remaining");
  });

  it.each([0, -100, 10.5])("refuse un montant non positif ou non entier (%p)", (amountCents) => {
    expect(
      refusalOf(() => standaloneCreditNoteBodyOf(STATE, [], { kind: "amount", amountCents })),
    ).toBe("credit_amount_not_positive");
  });

  it("refuse une facture offerte, rien à payer", () => {
    const offered = { ...STATE, nothingDue: true };

    expect(refusalOf(() => standaloneCreditNoteBodyOf(offered, [], { kind: "total" }))).toBe(
      "credit_nothing_due",
    );
  });

  it("refuse une facture de bons, et un avoir", () => {
    const ofOrders = Invoice.issue(issueInput()).toState();
    const note = credit({ kind: "amount", amountCents: 100 }).toState();

    expect(refusalOf(() => standaloneCreditNoteBodyOf(ofOrders, [], { kind: "total" }))).toBe(
      "credit_not_standalone",
    );
    expect(refusalOf(() => standaloneCreditNoteBodyOf(note, [], { kind: "total" }))).toBe(
      "credit_not_standalone",
    );
  });

  it("garde le Factur-X juste : aucune violation d'arithmétique, partiel comme total", () => {
    const partial = credit({ kind: "amount", amountCents: 777 });
    const total = credit({ kind: "total" });

    expect(facturXArithmeticViolations(renderFacturXml(partial))).toEqual([]);
    expect(facturXArithmeticViolations(renderFacturXml(total))).toEqual([]);
    expect(renderFacturXml(total)).toContain("Motif de l&apos;avoir : Coffrets cassés");
  });
});

describe("Invoice.standaloneCreditNote — les gardes de l'agrégat", () => {
  const body = standaloneCreditNoteBodyOf(STATE, [], { kind: "total" });
  const input = {
    id: "cn_guard",
    number: InvoiceNumber.compose("LFD", 2026, 90),
    issuedOn: STATE.issuedOn,
    corrected: INVOICE,
    priorCreditNotes: [],
    ...body,
    reason: "Erreur de saisie",
  };

  it("refuse un avoir sans motif", () => {
    expect(() => Invoice.standaloneCreditNote({ ...input, reason: "   " })).toThrow(
      InvalidCreditNoteError,
    );
  });

  it("refuse un corps qui dépasse ce qui reste, même construit à la main", () => {
    const prior = credit({ kind: "amount", amountCents: 100 });

    expect(() => Invoice.standaloneCreditNote({ ...input, priorCreditNotes: [prior] })).toThrow(
      CreditNoteExceedsInvoiceError,
    );
  });

  it("se relit tel qu'émis", () => {
    const note = Invoice.standaloneCreditNote(input);

    expect(Invoice.restore(note.toState()).toState()).toEqual(note.toState());
  });
});
