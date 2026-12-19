import { CompanyAccessRepository } from "../src/folie-event/programme/access/domain/ports/company-access.repository.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** La scène des suites de Folie Event : deux sociétés, l'admin qui gère les deux, Marie une seule. */
export const EVENT_ROOT = "/folie-event/admin";
export const ENTITIES = "/admin/accounting/legal-entities";
export const MARIE_SUB = "staff-marie";
const ADMIN_SUB = "staff-e2e";

export interface EventScene {
  readonly arcs: string;
  readonly isere: string;
}

export async function eventScene(ctx: E2eContext): Promise<EventScene> {
  const arcs = await company(ctx, "La Folie Douce Les Arcs", "552100554");
  const isere = await company(ctx, "La Folie Douce Val d'Isère", "732829320");
  // Chaque achat payant a sa facture (plan-e5 § 12.5) : un payant ne se publie
  // que pour une société qui facture.
  await invoicing(ctx, arcs, ARCS_ISSUER);
  await invoicing(ctx, isere, ISERE_ISSUER);
  const marieId = await hireMarie(ctx);
  await manage(ctx, E2E_STAFF_ID, [arcs, isere]);
  await manage(ctx, marieId, [arcs]);
  return { arcs, isere };
}

export async function company(ctx: E2eContext, name: string, siren: string): Promise<string> {
  const response = await ctx
    .asSub(ADMIN_SUB)
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name,
      legalForm: "SAS",
      siren,
      rcs: `Chambéry B ${siren}`,
      shareCapitalCents: 1_000_000,
      vatNumber: frenchVatNumber(siren),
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

/** Ce qui distingue une société émettrice d'une autre : préfixe, ICS et IBAN sont uniques. */
export interface Issuer {
  readonly prefix: string;
  readonly ics: string;
  readonly iban: string;
}

const ARCS_ISSUER: Issuer = {
  prefix: "ARC",
  ics: "FR72ZZZ123456",
  iban: "FR1420041010050500013M02606",
};
const ISERE_ISSUER: Issuer = {
  prefix: "ISE",
  ics: "FR19ZZZ654321",
  iban: "FR7630006000011234567890189",
};

/** Le numéro de TVA intracommunautaire français d'un SIREN : sa clé, puis lui. */
function frenchVatNumber(siren: string): string {
  const key = (12 + 3 * (Number(siren) % 97)) % 97;
  return `FR${String(key).padStart(2, "0")}${siren}`;
}

/**
 * Ce qu'une société doit porter pour émettre : son compte créancier (la
 * facture compose le vendeur avec lui), ses mentions de paiement et son
 * préfixe.
 */
export async function invoicing(
  ctx: E2eContext,
  entityId: string,
  { prefix, ics, iban }: Issuer,
): Promise<void> {
  await ctx
    .asSub(ADMIN_SUB)
    .put(`${ENTITIES}/${entityId}/creditor-identifier`)
    .send({ ics })
    .expect(204);
  await ctx
    .asSub(ADMIN_SUB)
    .put(`${ENTITIES}/${entityId}/creditor-account`)
    .send({
      iban,
      bic: "BNPAFRPP",
      holder: "La Folie Douce",
      line1: "12 rue du Fournil",
      line2: "",
      postalCode: "73000",
      city: "Chambéry",
      countryCode: "FR",
    })
    .expect(204);
  await ctx
    .asSub(ADMIN_SUB)
    .put(`${ENTITIES}/${entityId}/invoice-payment-terms`)
    .send({
      latePenaltyRateBasisPoints: 1_415,
      recoveryIndemnityCents: 4_000,
      earlyPaymentDiscount: "néant",
    })
    .expect(204);
  await ctx
    .asSub(ADMIN_SUB)
    .put(`${ENTITIES}/${entityId}/invoice-prefix`)
    .send({ prefix })
    .expect(204);
}

async function hireMarie(ctx: E2eContext): Promise<string> {
  const person = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Marie",
      lastName: "Blanc",
      email: "marie@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: MARIE_SUB,
    },
  });
  for (const resource of ["folie_event_programme", "media_library"] as const) {
    await ctx.prisma.staffPermissionOverride.create({
      data: { staffUserId: person.id, resource, action: "write", effect: "allow" },
    });
  }
  return person.id;
}

/** Ouvre ces sociétés à la personne, par l'agrégat. */
export async function manage(
  ctx: E2eContext,
  staffUserId: string,
  companies: readonly string[],
): Promise<void> {
  const accesses = ctx.app.get(CompanyAccessRepository, { strict: false });
  await ctx.app.get(UnitOfWork).run(async () => {
    const access = await accesses.load(staffUserId);
    for (const id of companies) {
      access.grant({ id, name: id, inService: true }, { name: staffUserId, active: true });
    }
    await accesses.save(access, new Date());
  });
}

/** Une image déposée ; sa largeur fait son identité. */
export async function poster(ctx: E2eContext, width: number): Promise<string> {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(600, 20);
  const deposit = await ctx
    .asSub(ADMIN_SUB)
    .post("/media")
    .attach("file", png, `affiche-${String(width)}.png`);
  expect(deposit.status).toBe(201);
  return jsonBody<{ url: string }>(deposit).url;
}
