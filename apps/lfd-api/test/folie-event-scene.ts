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
  return jsonBody<{ id: string }>(response).id;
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
