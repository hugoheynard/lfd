import { Invoice } from "../../../../invoice/domain/entities/invoice.js";
import { issueInput } from "../../../../invoice/domain/entities/__tests__/invoice-fixtures.js";
import type { InvoiceOrderReference } from "../../../../invoice/domain/entities/invoice.types.js";
import { renderFacturXml } from "../facturx-xml.js";
import {
  buyerOrderReferenceOf,
  sharedExternalOrderNumberOf,
} from "../invoice-buyer-order-reference.js";

/**
 * **BT-13** (`reference-de-commande-du-client.md`, § 6) :
 * l'engagement public d'abord, sinon la référence du client que TOUS les bons
 * partagent, sinon rien. Les jours ne sont comparés à aucune horloge.
 */

const ARMY = { number: "1300012345", serviceCode: "SERV-RH" };

function bon(id: string, externalOrderNumber?: string): InvoiceOrderReference {
  return {
    reference: `ORD-${id}`,
    receivedOn: "2026-11-04",
    ...(externalOrderNumber === undefined ? {} : { externalOrderNumber }),
  };
}

const BT13 =
  /<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>([^<]*)<\/ram:IssuerAssignedID>/u;

function bt13Of(orders: readonly InvoiceOrderReference[], commitment = false): string | null {
  const invoice = Invoice.issue(
    issueInput({ orders, ...(commitment ? { budgetCommitment: ARMY } : {}) }),
  );
  return BT13.exec(renderFacturXml(invoice))?.[1] ?? null;
}

describe("buyerOrderReferenceOf — les quatre cas de BT-13", () => {
  it("1. l'engagement public l'emporte, même si les bons partagent une référence", () => {
    const orders = [bon("a", "PO-778"), bon("b", "PO-778")];

    expect(buyerOrderReferenceOf({ budgetCommitment: ARMY, orders })).toBe(ARMY.number);
    expect(bt13Of(orders, true)).toBe(ARMY.number);
  });

  it("2. sans engagement, la référence que TOUS les bons portent — un bon (carte) ou plusieurs (le mois)", () => {
    expect(buyerOrderReferenceOf({ budgetCommitment: null, orders: [bon("a", "PO-778")] })).toBe(
      "PO-778",
    );
    const month = [bon("a", "PO-778"), bon("b", "PO-778")];
    expect(buyerOrderReferenceOf({ budgetCommitment: null, orders: month })).toBe("PO-778");
    expect(bt13Of(month)).toBe("PO-778");
  });

  it("3. deux références, ou un bon qui n'en a pas : vide — elles restent en note et sur la page", () => {
    const mixed = [bon("a", "PO-778"), bon("b", "PO-791")];
    const partial = [bon("a", "PO-778"), bon("b")];

    expect(buyerOrderReferenceOf({ budgetCommitment: null, orders: mixed })).toBeNull();
    expect(buyerOrderReferenceOf({ budgetCommitment: null, orders: partial })).toBeNull();
    expect(bt13Of(mixed)).toBeNull();
    expect(bt13Of(partial)).toBeNull();
  });

  it("4. ni engagement ni référence : vide, comme avant la référence", () => {
    const orders = [bon("a"), bon("b")];

    expect(buyerOrderReferenceOf({ budgetCommitment: null, orders })).toBeNull();
    expect(bt13Of(orders)).toBeNull();
  });

  it("une pièce sans bon (un avoir global) n'a pas de référence partagée", () => {
    expect(sharedExternalOrderNumberOf([])).toBeNull();
  });
});
