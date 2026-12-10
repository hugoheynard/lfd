/**
 * E2E de **la fiche de la société servie par la société** —
 * `GET admin/legal-entities` et `GET admin/legal-entities/:id`.
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * route est montée et gardée par la surface `b2b_accounting`, la fiche ne
 * porte rien du commerce, l'absence remonte en 404 à travers le filtre
 * d'erreurs, et l'IBAN ne ressort que par ses quatre derniers caractères.
 */
import type { LegalEntityRecordView } from "@lfd/contracts";

import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** SIREN dont la clé de Luhn est bonne : un SIREN inventé se fait refuser. */
const SIREN = "552100554";
const SIREN_BIS = "552081317";
/** IBAN d'exemple de la documentation EPC — clé mod-97 valide. */
const IBAN = "FR1420041010050500013M02606";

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

/** La déclaration passe par la route en service, celle du commerce. */
async function declare(name: string, siren: string): Promise<string> {
  const response = await admin()
    .post("/admin/accounting/legal-entities")
    .set(INTENT_KEY, freshIntent())
    .send({
      name,
      legalForm: "SAS",
      siren,
      rcs: `Chambéry B ${siren}`,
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

describe("La fiche de la société — admin/legal-entities", () => {
  it("rend une fiche au format société seul, sans rien du commerce", async () => {
    const id = await declare("La Folie Douce", SIREN);
    await admin()
      .put(`/admin/accounting/legal-entities/${id}/creditor-account`)
      .send({
        iban: IBAN,
        bic: "CEPAFRPP751",
        holder: "Crazeativity",
        line1: "Route de la Balme",
        line2: "",
        postalCode: "73150",
        city: "Val d'Isère",
        countryCode: "FR",
      })
      .expect(204);

    const response = await admin().get(`/admin/legal-entities/${id}`).expect(200);
    const entity = jsonBody<LegalEntityRecordView & Record<string, unknown>>(response);

    expect(entity).toMatchObject({
      id,
      name: "La Folie Douce",
      siren: SIREN,
      ics: "",
      creditorAccountLast4: "2606",
      archivedAt: null,
      canCollect: false,
      pendingCreditorAccount: null,
      isLastActive: true,
    });
    // Rien du prélèvement ni de la facturation : c'est la vue de la société.
    expect(entity["preNotificationDays"]).toBeUndefined();
    expect(entity["nextCollection"]).toBeUndefined();
    // 🔴 L'IBAN n'en sort pas en clair.
    expect(JSON.stringify(entity)).not.toContain(IBAN);
  });

  it("liste toutes les sociétés", async () => {
    await declare("Bêta", SIREN_BIS);
    await declare("Alpha", SIREN);

    const response = await admin().get("/admin/legal-entities").expect(200);
    const names = jsonBody<LegalEntityRecordView[]>(response).map((entity) => entity.name);

    expect(names).toEqual(["Alpha", "Bêta"]);
  });

  it("refuse en 404 un identifiant qui ne désigne aucune société", async () => {
    await admin().get("/admin/legal-entities/inconnue").expect(404);
  });

  it("refuse en 403 un membre sans le droit de la comptabilité", async () => {
    const id = await declare("La Folie Douce", SIREN);
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-fiche-societe", "comptoir-seul");

    await counter.agent.get("/admin/legal-entities").expect(403);
    await counter.agent.get(`/admin/legal-entities/${id}`).expect(403);
  });
});
