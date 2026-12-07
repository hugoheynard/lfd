/**
 * E2E de **l'adresse du détenteur lue sur son compte** — vrai Postgres.
 *
 * L'adresse du détenteur est celle de son compte (`users.email` du membre
 * `owner`), plus le texte de la fiche (`companies.contact_email`) : décidé par
 * Hugo le 2026-12-07 (Q4 de
 * `documentation/comptes-client/plan-changer-l-adresse-du-detenteur.md`).
 * Ce que seul le vrai SQL prouve : chaque lecture joint le membre `owner`
 * dans SA requête, et une société sans détenteur garde la fiche.
 *
 * Le cas réel : la fiche dit `cuisine@…`, le compte détenteur est sur
 * `dumont.c@…` — toutes les lectures doivent dire `dumont.c@…`.
 */
import type { CustomerSheetView } from "@lfd/contracts";
import type { CustomerAccessRowView } from "@lfd/backoffice-contracts";

import type { AccountView } from "../src/lafoliecoffee/account/domain/ports/account.reader.js";
import { PaymentMandateRepository } from "../src/lafoliecoffee/payments/domain/payment-mandate.repository.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";

const OWNER_SUB = "auth0|dumont";
const ACCOUNT_EMAIL = "dumont.c@ccas.fr";
const SHEET_EMAIL = "cuisine@ccas.fr";

/** Ce que la fiche staff rend du détenteur, et lui seul. */
interface DetailBody {
  readonly primaryContact: { readonly email: string };
  readonly contacts: readonly { readonly email: string; readonly role: string | null }[];
}

let ctx: E2eContext;
let companyId: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  companyId = (await createCompany(ctx.prisma)).id;
  await ctx.prisma.company.update({
    where: { id: companyId },
    data: { contactEmail: SHEET_EMAIL },
  });
  const owner = await createUser(ctx.prisma, { auth0Sub: OWNER_SUB, email: ACCOUNT_EMAIL });
  await attachTo(ctx.prisma, owner.id, companyId, CustomerRole.owner);
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub(E2E_STAFF_SUB);
}

describe("l'adresse du détenteur se lit sur son compte quand la fiche diverge", () => {
  it("la fiche staff : contact principal et carte détenteur", async () => {
    const response = await staff().get(`/admin/companies/${companyId}`).expect(200);
    const body = jsonBody<DetailBody>(response);

    expect(body.primaryContact.email).toBe(ACCOUNT_EMAIL);
    expect(body.contacts[0]).toMatchObject({ email: ACCOUNT_EMAIL, role: "owner" });
  });

  it("la liste des comptes clients", async () => {
    const response = await staff().get("/admin/companies").expect(200);
    const row = jsonBody<readonly (DetailBody & { readonly id: string })[]>(response).find(
      (company) => company.id === companyId,
    );

    expect(row?.primaryContact.email).toBe(ACCOUNT_EMAIL);
  });

  it("la fiche commerciale", async () => {
    const response = await staff().get(`/admin/companies/${companyId}/customer-sheet`).expect(200);

    expect(jsonBody<CustomerSheetView>(response).contactEmail).toBe(ACCOUNT_EMAIL);
  });

  it("la page « Accès clients »", async () => {
    const response = await staff().get("/admin/customer-access").expect(200);
    const row = jsonBody<readonly CustomerAccessRowView[]>(response).find(
      (candidate) => candidate.companyId === companyId,
    );

    expect(row).toMatchObject({ holder: { email: ACCOUNT_EMAIL }, otherMembers: 0 });
  });

  it("l'espace client (`GET /me`)", async () => {
    const response = await ctx.asSub(OWNER_SUB).get("/me").expect(200);
    const company = jsonBody<AccountView>(response).companies.find(
      (candidate) => candidate.id === companyId,
    );

    expect(company?.primaryContact.email).toBe(ACCOUNT_EMAIL);
  });

  it("le destinataire du mandat de prélèvement", async () => {
    const holder = await ctx.app.get(PaymentMandateRepository).findHolder(companyId);

    expect(holder?.email).toBe(ACCOUNT_EMAIL);
  });
});

describe("sans détenteur rattaché, la fiche reste la source", () => {
  it("rend l'adresse écrite sur la fiche", async () => {
    const bare = await createCompany(ctx.prisma);

    const response = await staff().get(`/admin/companies/${bare.id}`).expect(200);

    expect(jsonBody<DetailBody>(response).primaryContact.email).toBe(bare.contactEmail);
    const holder = await ctx.app.get(PaymentMandateRepository).findHolder(bare.id);
    expect(holder?.email).toBe(bare.contactEmail);
  });
});
