/**
 * E2E des **droits du staff sous estampille** — plan
 * `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`, § 3.
 *
 * La fiche lue par `sub` est gardée sous le sujet `staff`, poussé par
 * l'écoute. Ce que la vraie base dit : un rôle modifié et une suspension
 * mordent à la requête suivante, `nav_prefs` ne fait pas monter l'estampille,
 * la première entrée (liaison du `sub`) fonctionne, et une invitation
 * expirée est refusée sans aucune écriture.
 */
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { PgStampFeed } from "../src/platform/cache/pg-stamp-feed.js";
import { INVITATION_LIFETIME_DAYS } from "../src/platform/shared/invitation/invitation-expiry.js";
import { bootstrapE2e, daysAgo, type E2eContext } from "./e2e-harness.js";

const SUB = "staff-estampille";
const EMAIL = "estampille@lfc.test";
const VERIFIED = "verified|";
const WAIT_MS = 5_000;
const POLL_MS = 20;

const stubAdminVerifier = {
  verify: (
    token: string,
  ): Promise<{ subject: string; email?: string; emailVerified?: boolean; scopes: string[] }> =>
    Promise.resolve(
      token.startsWith(VERIFIED)
        ? {
            subject: `auth0|${token.slice(VERIFIED.length)}`,
            email: token.slice(VERIFIED.length),
            emailVerified: true,
            scopes: [],
          }
        : { subject: token, scopes: [] },
    ),
};

let ctx: E2eContext;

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
  const feed = ctx.app.get(PgStampFeed);
  await until(() => feed.status().state === "healthy");
});

async function until(condition: () => boolean): Promise<boolean> {
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if (condition()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return condition();
}

async function staffStamp(): Promise<bigint> {
  const rows = await ctx.prisma.$queryRaw<{ value: bigint }[]>`
    SELECT value FROM "public"."cache_stamps" WHERE subject = 'staff' AND scope = ''
  `;
  return rows[0]?.value ?? -1n;
}

/** Attend que l'écoute ait reçu l'estampille courante du staff : la fenêtre de l'écriture d'autrui. */
async function delivered(): Promise<void> {
  const target = await staffStamp();
  const feed = ctx.app.get(PgStampFeed);
  await until(() => BigInt(feed.latest("staff") ?? "-1") >= target);
}

async function accountant(): Promise<string> {
  const fiche = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Colette",
      lastName: "Bréal",
      email: EMAIL,
      role: "comptabilite",
      status: "active",
      auth0Id: SUB,
    },
  });
  return fiche.id;
}

describe("les droits du staff sous estampille", () => {
  it("un rôle modifié est vu à la requête suivante", async () => {
    await accountant();
    await ctx.asSub(SUB).get("/admin/orders").expect(200);
    await ctx.prisma.staffRoleDefinition.update({
      where: { key: "comptabilite" },
      data: { grants: [] },
    });
    await delivered();
    await ctx.asSub(SUB).get("/admin/orders").expect(403);
  });

  it("un staff suspendu est refusé à la requête suivante", async () => {
    const id = await accountant();
    await ctx.asSub(SUB).get("/admin/orders").expect(200);
    await ctx.prisma.staffUser.update({ where: { id }, data: { status: "suspended" } });
    await delivered();
    await ctx.asSub(SUB).get("/admin/orders").expect(403);
  });

  it("le profil /admin/me suit un rôle modifié, à la requête suivante", async () => {
    await accountant();
    const before = await ctx.asSub(SUB).get("/admin/me").expect(200);
    expect((before.body as { permissions: string[] }).permissions.length).toBeGreaterThan(0);
    await ctx.prisma.staffRoleDefinition.update({
      where: { key: "comptabilite" },
      data: { grants: [] },
    });
    await delivered();
    // Le rôle vidé ferme toutes les routes du rôle ; /admin/me reste ouvert à
    // toute fiche active, et dit désormais « aucun droit ».
    const after = await ctx.asSub(SUB).get("/admin/me").expect(200);
    expect((after.body as { permissions: string[] }).permissions).toEqual([]);
  });

  it("le profil /admin/me montre des préférences changées tout de suite, sans estampille", async () => {
    const id = await accountant();
    await ctx.asSub(SUB).get("/admin/me").expect(200);
    await ctx.prisma.staffUser.update({
      where: { id },
      data: { navPrefs: { worksheetCategory: "cat_e2e_atelier" } },
    });
    const me = await ctx.asSub(SUB).get("/admin/me").expect(200);
    expect(
      (me.body as { navPrefs: { worksheetCategory: string | null } }).navPrefs.worksheetCategory,
    ).toBe("cat_e2e_atelier");
  });

  it("une mise à jour de nav_prefs ne fait pas monter l'estampille", async () => {
    const id = await accountant();
    const before = await staffStamp();
    await ctx.prisma.staffUser.update({ where: { id }, data: { navPrefs: { pinned: ["x"] } } });
    expect((await staffStamp()).toString()).toBe(before.toString());
  });

  it("la première entrée lie le `sub` et ouvre l'accès", async () => {
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Paul",
        lastName: "Girard",
        email: "paul@lfc.test",
        role: "comptabilite",
        status: "invited",
        invitedAt: new Date(daysAgo(1)),
      },
    });
    const before = await staffStamp();
    await ctx.asSub(`${VERIFIED}paul@lfc.test`).get("/admin/me").expect(200);
    await ctx.asSub(`${VERIFIED}paul@lfc.test`).get("/admin/me").expect(200);
    expect((await staffStamp()) > before).toBe(true);
    const row = await ctx.prisma.staffUser.findUniqueOrThrow({ where: { email: "paul@lfc.test" } });
    expect(row).toMatchObject({ status: "active", auth0Id: "auth0|paul@lfc.test" });
  });

  it("une invitation expirée est refusée sans aucune écriture", async () => {
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Iris",
        lastName: "Morel",
        email: "iris@lfc.test",
        role: "comptabilite",
        status: "invited",
        auth0Id: "staff-expiree",
        invitedAt: new Date(daysAgo(INVITATION_LIFETIME_DAYS + 1)),
      },
    });
    await delivered();
    const before = await staffStamp();
    const response = await ctx.asSub("staff-expiree").get("/admin/me");
    expect(response.status).toBeGreaterThanOrEqual(400);
    const again = await ctx.asSub("staff-expiree").get("/admin/me");
    expect(again.status).toBe(response.status);
    expect((await staffStamp()).toString()).toBe(before.toString());
    const row = await ctx.prisma.staffUser.findUniqueOrThrow({ where: { email: "iris@lfc.test" } });
    expect(row.status).toBe("invited");
  });
});
