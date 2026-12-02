/**
 * E2E du **gel du titulaire sous une frappe concurrente** — plan
 * `documentation/comptabilite/facturation/plan-legal-entities.md`, § 4.2.
 *
 * Le gel (`first_mandate_issued_at`) refuse de changer le créancier imprimé
 * une fois un mandat frappé. Il ne tient que si la confirmation d'un compte et
 * la frappe se sérialisent : une confirmation qui a lu l'entité AVANT le gel
 * et l'écrit APRÈS doit échouer sur le verrou de version.
 *
 * L'entrelacement est rejoué dans l'ordre, sans course au hasard : la
 * confirmation charge l'entité (lecture d'avant le gel), la frappe passe en
 * entier par la vraie route et sa vraie transaction, puis la confirmation
 * mute l'agrégat et le sauve par le vrai dépôt. C'est exactement ce que fait
 * le handler de confirmation quand la frappe se glisse entre son `load` et
 * son `save`.
 *
 * Une seule frontière doublée : le verifier staff.
 */
import { LegalEntityChangedConcurrentlyError } from "../src/lafoliecoffee/accounting/domain/errors/creditor-account-review-errors.js";
import { LegalEntityRepository } from "../src/lafoliecoffee/accounting/domain/ports/legal-entity.repository.js";
import { Iban } from "../src/lafoliecoffee/accounting/domain/value-objects/iban.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** Le RIB d'un client, complet pour un mandat interentreprises. */
const RIB = {
  iban: "FR1420041010050500013M02606",
  bic: "CEPAFRPP751",
  holder: "Refuge du Col SARL",
  holderLegalForm: "SARL",
  line1: "12 rue des Alpages",
  line2: "",
  postalCode: "73150",
  city: "Val d'Isère",
  countryCode: "FR",
};

/** Le compte créancier confirmé, imprimé sur le mandat. */
const CREDITOR_ACCOUNT = {
  iban: "FR7630006000011234567890189",
  bic: "CEPAFRPP751",
  holder: "Crazeativity",
  line1: "Route de la Balme",
  line2: "",
  postalCode: "73150",
  city: "Val d'Isère",
  countryCode: "FR",
};

/** Le compte proposé, sous un AUTRE titulaire. */
const PROPOSED_IBAN = "FR7630004000031234567890143";
const PROPOSED_ACCOUNT = { ...CREDITOR_ACCOUNT, iban: PROPOSED_IBAN, holder: "Autre Société" };

/** La fiche staff qui confirme : une autre que celle qui a proposé. */
const CONFIRMER_STAFF_ID = "staff-confirmer";

const ENTITIES = "/admin/accounting/legal-entities";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

let ctx: E2eContext;
let issuerId: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  issuerId = await declareIssuer();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

/** Une entité émettrice complète, puis un compte proposé sous un autre titulaire. */
async function declareIssuer(): Promise<string> {
  const response = await staff()
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "Crazeativity",
      legalForm: "SAS",
      siren: "900000001",
      rcs: "Chambéry",
      shareCapitalCents: 1_000_000,
      vatNumber: "",
      address: {
        line1: "Route de la Balme",
        line2: "",
        postalCode: "73150",
        city: "Val d'Isère",
        countryCode: "FR",
      },
    })
    .expect(201);
  const id = jsonBody<{ id: string }>(response).id;
  await staff()
    .put(`${ENTITIES}/${id}/creditor-identifier`)
    .send({ ics: "FR00ZZZ900001" })
    .expect(204);
  await staff().put(`${ENTITIES}/${id}/creditor-account`).send(CREDITOR_ACCOUNT).expect(204);
  await staff().put(`${ENTITIES}/${id}/creditor-account`).send(PROPOSED_ACCOUNT).expect(204);
  return id;
}

/** Une société cliente avec son RIB : prête à recevoir un mandat. */
async function companyWithRib(): Promise<string> {
  const { id } = await createCompany(ctx.prisma);
  await staff().put(`/admin/companies/${id}/bank-account`).send(RIB).expect(204);
  return id;
}

describe("Le gel du titulaire sous une frappe concurrente", () => {
  // Rouge tant qu'E2 n'a pas fermé le trou ; passer en `it` en E2.
  it.failing(
    "un mandat frappé sous un titulaire que la société a changé dans le même temps : la confirmation est refusée",
    async () => {
      const repository = ctx.app.get(LegalEntityRepository);
      const confirmation = await repository.load(issuerId);
      const pending = confirmation?.pendingCreditorAccount ?? null;
      expect(confirmation?.creditorIdentityFrozen).toBe(false);
      expect(pending).not.toBeNull();

      // La frappe se glisse entre la lecture et l'écriture de la confirmation.
      await staff()
        .post(`/admin/companies/${await companyWithRib()}/mandate`)
        .expect(201);

      confirmation!.confirmCreditorAccount(
        pending!.id,
        Iban.create(PROPOSED_IBAN),
        CONFIRMER_STAFF_ID,
      );
      await expect(repository.save(confirmation!)).rejects.toBeInstanceOf(
        LegalEntityChangedConcurrentlyError,
      );
      const row = await ctx.prisma.legalEntity.findUniqueOrThrow({ where: { id: issuerId } });
      expect(row.creditorAccountHolder).toBe("Crazeativity");
    },
  );
});
