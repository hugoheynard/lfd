import { issueHandBuilt } from "./hand-built-invoice.js";
import { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import { issueInput } from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import type { InvoiceNumber } from "../src/invoicing/numbering/domain/value-objects/invoice-number.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/**
 * Une entité au préfixe `LFD` et une facture de deux bons émise par le vrai
 * émetteur — la scène des suites qui éprouvent une pièce émise en SQL
 * (pièces citées, immuabilité, nettoyage du corps v1). Les dates
 * d'émission ne sont jamais comparées à l'horloge.
 */

const ENTITIES = "/admin/accounting/legal-entities";
const ISSUED_ON = "2026-09-30";

export const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
export class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(
      new InvoiceFontsUnavailableError("fonts (suite des pièces émises)", null),
    );
  }
}

export async function entityWithPrefix(ctx: E2eContext): Promise<string> {
  const response = await ctx
    .asSub("staff-e2e")
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "La Folie Douce",
      legalForm: "SAS",
      siren: "552100554",
      rcs: "Chambéry B 552100554",
      shareCapitalCents: 1_000_000,
      vatNumber: "",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
  const entityId = jsonBody<{ id: string }>(response).id;
  await ctx
    .asSub("staff-e2e")
    .put(`${ENTITIES}/${entityId}/invoice-prefix`)
    .send({ prefix: "LFD" })
    .expect(204);
  return entityId;
}

/** Une facture de deux bons, construite par le domaine et émise par le vrai émetteur. */
export async function issueTwoOrders(ctx: E2eContext, entityId: string): Promise<Invoice> {
  const draft = (number: InvoiceNumber): Invoice => {
    const base = issueInput();
    return Invoice.issue(
      issueInput({
        id: "inv_ref",
        number,
        issuedOn: ISSUED_ON,
        seller: { ...base.seller, legalEntityId: entityId },
        ...(base.sellerFacts === null
          ? {}
          : {
              sellerFacts: { ...base.sellerFacts, legalEntityId: entityId, invoicePrefix: "LFD" },
            }),
        orders: [
          {
            reference: "ORD-1",
            receivedOn: ISSUED_ON,
            deliveryNoteNumbers: ["BL-1"],
            externalOrderNumber: "PO-1",
          },
          { reference: "ORD-2", receivedOn: ISSUED_ON },
        ],
      }),
    );
  };
  return issueHandBuilt(ctx.app, entityId, ISSUED_ON, draft, ["o_1", "o_2"]);
}
