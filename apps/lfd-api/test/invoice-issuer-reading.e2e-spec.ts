/**
 * E2E de **la lecture de l'émetteur servie par la facturation** —
 * `GET admin/accounting/legal-entities/:id/invoice-issuer`.
 *
 * Ce qu'aucun test unitaire ne prouve : la route est montée à côté de la fiche
 * du commerce sans la recouvrir, elle dit les mêmes valeurs que cette fiche,
 * l'absence remonte en 404 et la surface refuse un membre sans droit.
 */
import type { InvoiceIssuerView, LegalEntityView } from "@lfd/contracts";

import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** SIREN dont la clé de Luhn est bonne : un SIREN inventé se fait refuser. */
const SIREN = "552100554";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

async function declare(): Promise<string> {
  const response = await admin()
    .post("/admin/accounting/legal-entities")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "La Folie Douce",
      legalForm: "SAS",
      siren: SIREN,
      rcs: `Chambéry B ${SIREN}`,
      shareCapitalCents: 1_000_000,
      vatNumber: "FR89552100554",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

describe("L'émetteur des factures — admin/accounting/legal-entities/:id/invoice-issuer", () => {
  it("rend ce que la fiche du commerce dit, après les réglages posés", async () => {
    const id = await declare();
    const base = `/admin/accounting/legal-entities/${id}`;
    await admin().put(`${base}/invoice-prefix`).send({ prefix: "LFD" }).expect(204);
    await admin()
      .put(`${base}/invoice-payment-terms`)
      .send({
        latePenaltyRateBasisPoints: 1_415,
        recoveryIndemnityCents: 4_000,
        earlyPaymentDiscount: "néant",
      })
      .expect(204);

    const issuer = jsonBody<InvoiceIssuerView>(
      await admin().get(`${base}/invoice-issuer`).expect(200),
    );
    const sheet = jsonBody<LegalEntityView>(await admin().get(base).expect(200));

    expect(issuer).toEqual({
      legalEntityId: id,
      invoicePaymentTerms: sheet.invoicePaymentTerms,
      invoicePrefix: sheet.invoicePrefix,
      invoicePrefixFrozen: sheet.invoicePrefixFrozen,
      transferDueDaysAfterIssue: sheet.transferDueDaysAfterIssue,
      missingToInvoice: sheet.missingToInvoice,
    });
    expect(issuer.invoicePrefix).toBe("LFD");
    expect(issuer.invoicePrefixFrozen).toBe(false);
  });

  it("dit ce qui manque pour facturer comme la fiche du commerce, entité fraîche", async () => {
    const id = await declare();
    const base = `/admin/accounting/legal-entities/${id}`;

    const issuer = jsonBody<InvoiceIssuerView>(
      await admin().get(`${base}/invoice-issuer`).expect(200),
    );
    const sheet = jsonBody<LegalEntityView>(await admin().get(base).expect(200));

    expect(issuer.missingToInvoice.length).toBeGreaterThan(0);
    expect(issuer.missingToInvoice).toEqual(sheet.missingToInvoice);
  });

  it("refuse en 404 un identifiant qui ne désigne aucune société", async () => {
    await admin().get("/admin/accounting/legal-entities/inconnue/invoice-issuer").expect(404);
  });

  it("refuse en 403 un membre sans le droit de la comptabilité", async () => {
    const id = await declare();
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-emetteur", "comptoir-seul");

    await counter.agent.get(`/admin/accounting/legal-entities/${id}/invoice-issuer`).expect(403);
  });
});
