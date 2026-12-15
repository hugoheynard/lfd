import type { CarrierNote } from "@lfd/backoffice-contracts";

import { DeliveryNote } from "../../entities/delivery-note.js";
import { DeliveryNoteWithoutTermsError } from "../../errors/delivery-note-errors.js";
import { ORDER_TERMS } from "../../value-objects/__tests__/delivery-note-terms.fixture.js";
import { carrierNoteOf, clientNoteOf, staffNoteOf } from "../delivery-note-sheet.js";
import {
  handedOverNote,
  HANDED_OVER_AT,
  HEAD,
  PLANNED_AT,
  plannedNote,
  PRO_BILLING,
  VAT_SHARES,
} from "./delivery-note-sheet.fixture.js";

/** Un BL d'avant E4a : son en-tête est vide (CHECK « tout ou rien »). */
function withoutTerms() {
  return DeliveryNote.rehydrate({ ...plannedNote().toState(), terms: null }).toState();
}

/**
 * Le test de compilation du plan E5a, § 4 : le type du BL de transport n'a
 * AUCUNE clé qui ressemble à un montant — ni sur lui, ni sur ses lignes.
 */
type MoneyLike = `${string}Cents` | `${string}Millicents` | "money" | "vatRate";
type CarrierMoneyKeys = Extract<keyof CarrierNote | keyof CarrierNote["lines"][number], MoneyLike>;
const CARRIER_HAS_NO_MONEY: [CarrierMoneyKeys] extends [never] ? true : false = true;

describe("carrierNoteOf — le BL de transport", () => {
  it("n'a aucun champ monétaire dans son type", () => {
    expect(CARRIER_HAS_NO_MONEY).toBe(true);
  });

  it("porte le numéro, la commande, le client, l'adresse et les quantités — et aucun montant", () => {
    const note = carrierNoteOf(handedOverNote(), HEAD);

    expect(note).toMatchObject({
      audience: "carrier",
      number: "BL-1042-1",
      orderReference: "ORD-1042",
      receivedOn: "1970-01-02",
      customer: HEAD.customer,
      fulfillment: HEAD.fulfillment,
      issuedAt: HANDED_OVER_AT.toISOString(),
    });
    expect(note.lines).toEqual([
      { sku: "PAIN-001", productName: "Pain de campagne", quantity: 12 },
      { sku: "VIEN-002", productName: "Croissant", quantity: 6 },
    ]);
    expect(JSON.stringify(note)).not.toMatch(/Cents|Millicents|money/u);
  });

  it("s'imprime même sur un BL d'avant E4a, qui n'a pas de totaux", () => {
    expect(carrierNoteOf(withoutTerms(), HEAD).lines).toHaveLength(2);
  });

  /** P5 (`vente-au-poids.md`) : sans l'unité, « 1250 » se lisait en pièces. */
  it("dit l'unité d'une ligne au poids, et seulement d'elle", () => {
    const state = handedOverNote();
    const lines = state.lines.map((line, index) =>
      index === 0 ? { ...line, quantity: 1_250, saleUnit: "weight" as const } : line,
    );
    const note = carrierNoteOf({ ...state, lines }, HEAD);

    expect(note.lines).toEqual([
      { sku: "PAIN-001", productName: "Pain de campagne", quantity: 1_250, saleUnit: "weight" },
      { sku: "VIEN-002", productName: "Croissant", quantity: 6 },
    ]);
  });

  /** Sans prix, « 30 pains », « 10 pains », « 10 pains » se lisaient comme trois livraisons. */
  it("dit une ligne par article d'un bon à gestes, options additionnées", () => {
    const state = handedOverNote();
    const [first, second] = state.lines;
    if (first === undefined || second === undefined) {
      throw new Error("la fixture porte deux lignes");
    }
    const sliced = (quantity: number) => ({
      group: "cut",
      groupName: "Coupe",
      choice: "sliced",
      choiceLabel: "tranché",
      quantity,
      position: 0,
    });
    const gesture = {
      mode: "offered",
      chainUnitMillicents: 95_200,
      reasonCode: "goodwill",
    } as const;
    const note = carrierNoteOf(
      {
        ...state,
        lines: [
          { ...first, quantity: 7, optionChoices: [sliced(7)] },
          { ...first, quantity: 5, gesture, optionChoices: [sliced(1)] },
          second,
        ],
      },
      HEAD,
    );

    expect(note.lines).toEqual([
      {
        sku: "PAIN-001",
        productName: "Pain de campagne",
        quantity: 12,
        options: [{ groupName: "Coupe", choiceLabel: "tranché", quantity: 8 }],
      },
      { sku: "VIEN-002", productName: "Croissant", quantity: 6 },
    ]);
  });
});

describe("clientNoteOf — le BL chiffré", () => {
  /**
   * Régression : l'appelant passe la feuille ENTIÈRE de la commande, dont les
   * montants recouvraient ceux du BL — un bon corrigé, parti incomplet ou à
   * geste imprimait le total de la commande sous ses propres lignes.
   */
  it("garde SES montants quand la commande en porte d'autres", () => {
    const state = handedOverNote();
    const own = { ...ORDER_TERMS, vatShares: VAT_SHARES, subtotalCents: 5_700, totalCents: 6_014 };
    const orderSheet = {
      ...clientNoteOf(state, HEAD, PRO_BILLING).money,
      subtotalCents: 99_900,
      discountCents: 900,
      totalCents: 99_000,
      pretaxCents: 88_000,
      vatCents: 1,
      discountLines: [{ label: "Remise", cents: 900, ttcCents: null }],
      pickupDiscountBase: { eligibleHtCents: 99_900, eligibleTtcCents: null, excludedSkus: [] },
    };
    const { money } = clientNoteOf({ ...state, terms: own }, HEAD, {
      ...PRO_BILLING,
      money: orderSheet,
    });

    expect(money).toMatchObject({
      subtotalCents: 5_700,
      discountCents: own.discountCents,
      vatCents: own.vatCents,
      totalCents: 6_014,
      // L'assiette de la remise est celle de ce qui est livré.
      pickupDiscountBase: { eligibleHtCents: 49_481 },
    });
    expect(money.pretaxCents).not.toBe(88_000);
    expect(money).not.toHaveProperty("discountLines");
  });

  it("lit ses montants sur le BL, et la TVA par taux recopiée", () => {
    const state = plannedNote().toState();
    const note = clientNoteOf(state, HEAD, PRO_BILLING);

    expect(note.money).toMatchObject({
      subtotalCents: state.terms?.subtotalCents,
      totalCents: state.terms?.totalCents,
      vatShares: VAT_SHARES,
      currency: "EUR",
      settlement: "account",
    });
    expect(note.issuedAt).toBe(PLANNED_AT.toISOString());
  });

  /**
   * Plan L6 : le « Total HT » du BL est celui du LIVRÉ — la règle du bon
   * (`orderPretaxCents`) sur SES montants, jamais ceux de la commande.
   */
  it("porte le HT livré, calculé sur ses propres montants", () => {
    const state = plannedNote().toState();
    const delivered = state.terms && {
      ...state.terms,
      subtotalCents: 10_000,
      discountCents: 1_000,
      voucherDiscountCents: 500,
      deliveryFeeCents: 300,
      lateFeeCents: 200,
    };

    const note = clientNoteOf({ ...state, terms: delivered }, HEAD, PRO_BILLING);

    expect(note.money.pretaxCents).toBe(9_000);
  });

  it("ne descend pas sous zéro quand les remises dépassent le livré", () => {
    const state = plannedNote().toState();
    const delivered = state.terms && {
      ...state.terms,
      subtotalCents: 1_000,
      discountCents: 800,
      voucherDiscountCents: 500,
      deliveryFeeCents: 300,
      lateFeeCents: 0,
    };

    expect(clientNoteOf({ ...state, terms: delivered }, HEAD, PRO_BILLING).money.pretaxCents).toBe(
      300,
    );
  });

  it("marque la ligne hors remise de retrait, et elle seule", () => {
    const note = clientNoteOf(plannedNote().toState(), HEAD, PRO_BILLING);

    expect(note.lines[0]).not.toHaveProperty("pickupDiscountEligible");
    expect(note.lines[1]?.pickupDiscountEligible).toBe(false);
  });

  it("n'imprime pas le téléphone de l'acheteur sur un BL pro", () => {
    expect(clientNoteOf(plannedNote().toState(), HEAD, PRO_BILLING).customerPhone).toBeNull();
  });

  it("le garde sur un BL public", () => {
    const note = clientNoteOf(plannedNote().toState(), HEAD, { ...PRO_BILLING, variant: "public" });

    expect(note.customerPhone).toBe("06 11 11 11 11");
  });

  it("rend « dont TVA » au total plutôt qu'un détail deviné, quand la forme recopiée est inconnue", () => {
    const state = plannedNote().toState();
    const odd = { ...state, terms: state.terms && { ...state.terms, vatShares: [{ x: 1 }] } };

    expect(clientNoteOf(odd, HEAD, PRO_BILLING).money.vatShares).toBeNull();
  });

  it("refuse un BL sans totaux plutôt que d'inventer ses montants", () => {
    expect(() => clientNoteOf(withoutTerms(), HEAD, PRO_BILLING)).toThrow(
      DeliveryNoteWithoutTermsError,
    );
  });
});

describe("staffNoteOf — le BL de l'équipe", () => {
  it("ajoute l'état et ses dates", () => {
    const note = staffNoteOf(handedOverNote(), HEAD, PRO_BILLING);

    expect(note).toMatchObject({
      audience: "staff",
      status: "handed_over",
      plannedAt: PLANNED_AT.toISOString(),
      handedOverAt: HANDED_OVER_AT.toISOString(),
      voidedAt: null,
    });
    expect(note.lines[0]?.sku).toBe("PAIN-001");
  });

  it("montre un BL sans totaux, montants à null, au lieu de faire tomber la liste", () => {
    expect(staffNoteOf(withoutTerms(), HEAD, PRO_BILLING).money).toBeNull();
  });
});
