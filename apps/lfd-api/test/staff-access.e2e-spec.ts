/**
 * E2E du **mur staff** : porter un jeton valide ne suffit pas, il faut être
 * quelqu'un — et ce quelqu'un a un périmètre.
 *
 * C'est la suite qui prouve que le modèle d'accès existe pour de bon. Sans elle,
 * `@AdminSurface` serait une annotation dont on espère qu'elle sert à quelque
 * chose. Chaque cas ici correspond à une décision de
 * `documentation/droits-et-permissions/architecture-acces-staff.md`.
 */
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import type { RoleGrant, StaffUserView } from "@lfd/backoffice-contracts";

import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";

/** Le comptable : il écrit les commandes, ne touche ni aux réglages ni à l'annuaire. */
const ACCOUNTANT_SUB = "staff-comptable";
const ACCOUNTANT_EMAIL = "compta@lfc.test";

/** Un porteur de jeton parfaitement valide, mais inconnu de l'annuaire. */
const STRANGER_SUB = "staff-inconnu";

/** Un jeton `verified|<adresse>` atteste une adresse VÉRIFIÉE : la première entrée par e-mail. */
const VERIFIED = "verified|";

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
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Colette",
      lastName: "Bréal",
      email: ACCOUNTANT_EMAIL,
      role: "comptabilite",
      status: "active",
      auth0Id: ACCOUNTANT_SUB,
    },
  });
});

const accountant = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(ACCOUNTANT_SUB);

describe("le mur staff — un jeton valide ne suffit pas", () => {
  it("refuse un porteur inconnu de l'annuaire", async () => {
    // Côté client, un `sub` inconnu est provisionné ; côté staff il est refusé.
    // On ne rejoint pas l'équipe en se connectant.
    await ctx.asSub(STRANGER_SUB).get("/admin/orders").expect(403);
  });

  it("refuse une personne suspendue", async () => {
    // Le geste du départ ferme tout, immédiatement, sans rien détruire.
    await ctx.prisma.staffUser.update({
      where: { email: ACCOUNTANT_EMAIL },
      data: { status: "suspended" },
    });

    await accountant().get("/admin/orders").expect(403);
  });
});

describe("le mur staff — chacun son périmètre", () => {
  it("laisse le comptable lire les commandes", async () => {
    await accountant().get("/admin/orders").expect(200);
  });

  it("lui refuse l'annuaire des utilisateurs", async () => {
    // `staff` n'est ouvert qu'à `admin` : accorder des droits est le seul geste
    // qui permet de s'en accorder.
    await accountant().get("/admin/staff-users").expect(403);
  });

  it("lui laisse LIRE les réglages mais pas les ÉCRIRE", async () => {
    // L'action se déduit du verbe, sans qu'aucune route ait eu à la déclarer :
    // sur la même ressource, le GET passe et l'écriture est refusée. L'id est
    // volontairement introuvable — le guard tranche AVANT que la ressource soit
    // cherchée, donc un 400 ici prouverait déjà qu'on est passé. Reporté sur
    // le pied de page le 2026-10-13 : les heures limites ont quitté
    // `b2b_settings` pour `lfc_order_settings` (plan-reglages-commandes.md, O1a).
    await accountant().get("/admin/content/footer").expect(200);

    const response = await accountant().put("/admin/content/footer").send({});
    expect(response.status).toBe(403);
  });

  it("lui refuse la croissance, qui n'est pas de la donnée comptable", async () => {
    await accountant().get("/admin/cockpit").expect(403);
  });
});

describe("le mur staff — /admin/me", () => {
  it("répond même à qui n'a presque aucun droit", async () => {
    // Sinon il faudrait un droit pour apprendre qu'on n'en a aucun, et l'écran
    // ne pourrait pas se dessiner.
    const response = await accountant().get("/admin/me").expect(200);
    const me = response.body as { role: string; permissions: string[] };

    expect(me.role).toBe("comptabilite");
    expect(me.permissions).toContain("b2b_orders:write");
    expect(me.permissions).not.toContain("staff_access:read");
  });

  it("ne répond pas à un inconnu", async () => {
    await ctx.asSub(STRANGER_SUB).get("/admin/me").expect(403);
  });

  /**
   * La colonne `nav_prefs` est neuve (2026-09-13) : toutes les fiches d'avant
   * valent `NULL`, comme celle que ce `beforeEach` sème. Un `null` rendu tel
   * quel obligerait chaque écran à décider de ce que « rien de choisi » veut
   * dire — et ils divergeraient.
   */
  it("rend des préférences déjà pourvues de leurs défauts, colonne vide comprise", async () => {
    const response = await accountant().get("/admin/me").expect(200);

    expect(response.body).toMatchObject({ navPrefs: { worksheetCategory: null } });
  });
});

describe("le mur staff — /admin/me/prefs", () => {
  it("retient la fiche d'atelier de la personne, pas de la machine", async () => {
    await accountant().patch("/admin/me/prefs").send({ worksheetCategory: "pains" }).expect(204);

    // La commande ne rend rien : on relit, comme le fera l'écran.
    const response = await accountant().get("/admin/me").expect(200);
    expect(response.body).toMatchObject({ navPrefs: { worksheetCategory: "pains" } });
  });

  it("laisse effacer le choix", async () => {
    await accountant().patch("/admin/me/prefs").send({ worksheetCategory: "pains" }).expect(204);
    await accountant().patch("/admin/me/prefs").send({ worksheetCategory: null }).expect(204);

    const response = await accountant().get("/admin/me").expect(200);
    expect(response.body).toMatchObject({ navPrefs: { worksheetCategory: null } });
  });

  /**
   * La fusion, vue de bout en bout : le sac porte une clé que l'API d'aujourd'hui
   * ne connaît pas (une préférence d'un front plus récent, ou plus ancien). Une
   * écriture qui remplacerait le sac entier la ferait disparaître en silence.
   */
  it("n'efface pas une préférence qu'il ne connaît pas", async () => {
    await ctx.prisma.staffUser.update({
      where: { email: ACCOUNTANT_EMAIL },
      data: { navPrefs: { densite: "compacte" } },
    });

    await accountant()
      .patch("/admin/me/prefs")
      .send({ worksheetCategory: "viennoiseries" })
      .expect(204);

    const row = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    expect(row.navPrefs).toEqual({ densite: "compacte", worksheetCategory: "viennoiseries" });
  });

  /**
   * 🔴 Le bout en bout de la fusion entre DEUX préférences, sur la vraie
   * colonne : le communicant pose sa famille de sections, et le réglage du
   * fournil reste. C'est ce que le `.partial()` du contrat achète — une charge
   * qui ne nomme pas une clé ne la remet pas à son défaut.
   */
  it("pose la famille de sections sans effacer la fiche d'atelier", async () => {
    await accountant().patch("/admin/me/prefs").send({ worksheetCategory: "pains" }).expect(204);
    await accountant()
      .patch("/admin/me/prefs")
      .send({ productSectionFamily: "communication" })
      .expect(204);

    const response = await accountant().get("/admin/me").expect(200);
    expect(response.body).toMatchObject({
      navPrefs: { worksheetCategory: "pains", productSectionFamily: "communication" },
    });
  });

  it("refuse une famille de sections que l'écran ne porte pas", async () => {
    await accountant()
      .patch("/admin/me/prefs")
      .send({ productSectionFamily: "photos" })
      .expect(400);
  });

  it("refuse une catégorie vide — le choix se pose ou s'efface, il ne se vide pas", async () => {
    await accountant().patch("/admin/me/prefs").send({ worksheetCategory: "   " }).expect(400);
  });

  /**
   * L'écriture vit sur la surface réflexive : elle n'exige aucune permission,
   * parce qu'elle ne touche QUE la personne que le jeton désigne. Elle exige en
   * revanche d'être quelqu'un.
   */
  it("n'écrit rien pour un inconnu de l'annuaire", async () => {
    await ctx
      .asSub(STRANGER_SUB)
      .patch("/admin/me/prefs")
      .send({ worksheetCategory: "pains" })
      .expect(403);
  });
});

describe("le mur staff — une décision mord tout de suite", () => {
  it("ferme l'accès dès la suspension, sans attendre l'expiration du cache", async () => {
    // Le cœur du problème : la résolution garde un cache de 30 s. Sans oubli
    // explicite au moment de la mutation, la personne suspendue continuerait
    // d'entrer pendant une demi-minute — et c'est justement la demi-minute où
    // on suspend dans l'urgence.
    //
    // La lecture qui précède est indispensable : elle **remplit** le cache. Sans
    // elle, le test passerait même sans invalidation, faute de rien à oublier.
    await accountant().get("/admin/orders").expect(200);

    const target = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    await ctx
      .asSub(E2E_STAFF_SUB)
      .patch(`/admin/staff-users/${target.id}/status`)
      .set(INTENT_KEY, freshIntent())
      .send({ status: "suspended" })
      .expect(204);

    await accountant().get("/admin/orders").expect(403);
  });

  it("applique un changement de rôle sans délai", async () => {
    // Même mécanique dans l'autre sens : ouvrir doit être aussi immédiat que
    // fermer, sinon on croit la mutation perdue et on la refait.
    await accountant().get("/admin/cockpit").expect(403);

    const target = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    await ctx
      .asSub(E2E_STAFF_SUB)
      .patch(`/admin/staff-users/${target.id}`)
      .send({
        firstName: "Colette",
        lastName: "Bréal",
        email: ACCOUNTANT_EMAIL,
        role: "commercial",
        overrides: [],
      })
      .expect(204);

    await accountant().get("/admin/cockpit").expect(200);
  });

  /**
   * L'écran des dérogations (DG7, `plan-droits-par-geste.md` DG-D9) : accorder
   * puis retirer PAR LA ROUTE de la fiche, et l'effectif suit — au guard comme
   * dans la liste de l'annuaire, que le même résolveur calcule.
   *
   * Chaque lecture qui précède une écriture REMPLIT le cache de 30 s : sans
   * l'oubli que fait l'édition, le second appel lirait l'état d'avant.
   */
  it("accorder puis retirer une dérogation change l'effectif sans attendre le cache", async () => {
    const target = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    await accountant().get("/admin/cockpit").expect(403);

    await editAccountantOverrides(target.id, [
      { resource: "b2b_growth", action: "read", effect: "allow" },
    ]);
    await accountant().get("/admin/cockpit").expect(200);
    expect(await listedPermissions(target.id)).toContain("b2b_growth:read");

    await editAccountantOverrides(target.id, []);
    await accountant().get("/admin/cockpit").expect(403);
    expect(await listedPermissions(target.id)).not.toContain("b2b_growth:read");
  });

  it("un refus posé par la route retire ce que le rôle donne, puis le retirer le rend", async () => {
    const target = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    await accountant().get("/admin/orders").expect(200);

    await editAccountantOverrides(target.id, [
      { resource: "b2b_orders", action: "read", effect: "deny" },
    ]);
    await accountant().get("/admin/orders").expect(403);
    // Refuser la lecture refuse l'écriture : l'effectif n'a plus ni l'une ni l'autre.
    const denied = await listedPermissions(target.id);
    expect(denied).not.toContain("b2b_orders:read");
    expect(denied).not.toContain("b2b_orders:write");

    await editAccountantOverrides(target.id, []);
    await accountant().get("/admin/orders").expect(200);
  });

  it("refuse à qui n'a pas l'annuaire de poser une dérogation (403), sans rien écrire", async () => {
    const target = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    await accountant()
      .patch(`/admin/staff-users/${target.id}`)
      .send(accountantEdit([{ resource: "b2b_growth", action: "read", effect: "allow" }]))
      .expect(403);

    expect(
      await ctx.prisma.staffPermissionOverride.count({ where: { staffUserId: target.id } }),
    ).toBe(0);
  });
});

type OverrideBody = {
  readonly resource: string;
  readonly action: "read" | "write";
  readonly effect: "allow" | "deny";
};

function accountantEdit(overrides: readonly OverrideBody[]): Record<string, unknown> {
  return {
    firstName: "Colette",
    lastName: "Bréal",
    email: ACCOUNTANT_EMAIL,
    role: "comptabilite",
    overrides,
  };
}

async function editAccountantOverrides(
  id: string,
  overrides: readonly OverrideBody[],
): Promise<void> {
  await ctx
    .asSub(E2E_STAFF_SUB)
    .patch(`/admin/staff-users/${id}`)
    .send(accountantEdit(overrides))
    .expect(204);
}

/** L'effectif tel que l'annuaire le sert — ce que l'écran affiche une fois enregistré. */
async function listedPermissions(id: string): Promise<readonly string[]> {
  const response = await ctx.asSub(E2E_STAFF_SUB).get("/admin/staff-users").expect(200);
  const fiche = jsonBody<readonly StaffUserView[]>(response).find((entry) => entry.id === id);
  if (fiche === undefined) {
    throw new Error(`fiche ${id} absente de l'annuaire`);
  }
  return fiche.permissions;
}

describe("le mur staff — la dérogation, en vrai", () => {
  it("ouvre une ressource que le rôle ne donne pas", async () => {
    const staffUser = await ctx.prisma.staffUser.findUniqueOrThrow({
      where: { email: ACCOUNTANT_EMAIL },
    });
    await ctx.prisma.staffPermissionOverride.create({
      data: {
        staffUserId: staffUser.id,
        resource: "b2b_growth",
        action: "read",
        effect: "allow",
        // Aucun auteur inventé (le `sub` n'a plus de colonne depuis le 2026-09-18) :
        // cette suite éprouve le mur, pas l'imputation.
      },
    });

    await accountant().get("/admin/cockpit").expect(200);
  });
});

/**
 * Le balayage : **aucune** surface admin ne répond à quelqu'un que l'annuaire
 * ignore. Une par ressource, parce que c'est le mappage qui peut se tromper —
 * un contrôleur rangé sous la mauvaise ressource ouvrirait une porte au mauvais
 * métier, et le guard n'aurait aucun moyen de s'en apercevoir.
 */
describe("le mur staff — le balayage des huit ressources", () => {
  const SURFACES: readonly { readonly resource: string; readonly path: string }[] = [
    { resource: "b2b_companies", path: "/admin/companies" },
    { resource: "b2b_orders", path: "/admin/orders" },
    { resource: "b2b_growth", path: "/admin/cockpit" },
    { resource: "b2b_appointments", path: "/admin/appointments?from=2026-08-01&to=2026-08-31" },
    { resource: "b2b_support", path: "/admin/support-requests" },
    { resource: "b2b_settings", path: "/admin/content/footer" },
    { resource: "lfc_order_settings", path: "/admin/order-cutoffs/general" },
    { resource: "lfc_order_settings", path: "/admin/customer-cancellation" },
    { resource: "lfc_order_opening", path: "/admin/order-opening" },
    { resource: "staff_access", path: "/admin/staff-users" },
    { resource: "me", path: "/admin/me" },
  ];

  it.each(SURFACES)("refuse $resource à un inconnu", async ({ path }) => {
    const response = await ctx.asSub(STRANGER_SUB).get(path);

    // 403, jamais 200 — et jamais 404 non plus : une route qui n'existe pas
    // ferait passer ce test sans rien prouver.
    expect(response.status).toBe(403);
  });

  it.each(SURFACES)("ouvre $resource à un administrateur", async ({ path }) => {
    // Le pendant indispensable : sans lui, une faute de frappe dans le chemin
    // rendrait le test précédent vert pour la mauvaise raison.
    await ctx.prisma.staffUser.update({
      where: { email: ACCOUNTANT_EMAIL },
      data: { role: "admin" },
    });

    const response = await accountant().get(path);

    expect(response.status).toBe(200);
  });
});

/**
 * D7 du plan des phrases : la première entrée d'une fiche la passait à
 * `active` sans rien écrire au journal — la seule activation invisible.
 */
describe("le mur staff — la première entrée se journalise", () => {
  const NEWCOMER_EMAIL = "paul@lfc.test";

  it("écrit `staff_user.activated` à la première connexion, la fiche pour auteur ; la seconde n'écrit rien", async () => {
    const fiche = await ctx.prisma.staffUser.create({
      data: {
        firstName: "Paul",
        lastName: "Girard",
        email: NEWCOMER_EMAIL,
        role: "comptabilite",
        status: "invited",
        // Une invitation qui VIT : une expirée est refusée depuis le 2026-10-10
        // (`invitation-expiry.e2e-spec.ts`).
        invitedAt: new Date(daysAgo(1)),
      },
    });

    await ctx.asSub(`${VERIFIED}${NEWCOMER_EMAIL}`).get("/admin/me").expect(200);
    await ctx.asSub(`${VERIFIED}${NEWCOMER_EMAIL}`).get("/admin/me").expect(200);
    await ctx.drain();

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: fiche.id },
      select: { type: true, actorType: true, actorId: true, actorName: true, payload: true },
    });
    expect(facts).toEqual([
      {
        type: "staff_user.activated",
        actorType: "staff",
        actorId: fiche.id,
        actorName: "Paul Girard",
        payload: { subjectLabel: "Paul Girard", person: { firstName: "Paul", lastName: "Girard" } },
      },
    ]);
    const row = await ctx.prisma.staffUser.findUniqueOrThrow({ where: { id: fiche.id } });
    expect(row).toMatchObject({ status: "active", auth0Id: `auth0|${NEWCOMER_EMAIL}` });
  });
});

/**
 * Les réglages des commandes ont quitté `b2b_settings` le 2026-10-13
 * (`documentation/commandes/passation/plan-reglages-commandes.md`, §3.4, lot O1a) :
 * l'heure limite et l'annulation sous `lfc_order_settings`, l'ouverture sous
 * `lfc_order_opening`. Tenir les réglages plateforme n'y ouvre plus rien.
 */
describe("le mur staff — les réglages des commandes ont leurs droits", () => {
  /** Un rôle créé à l'écran, qui ne tient que ces droits, et une personne qui le porte. */
  async function holderOf(key: string, grants: readonly RoleGrant[]) {
    await ctx
      .asSub(E2E_STAFF_SUB)
      .post("/admin/staff-roles")
      .send({ key, label: key, grants })
      .expect(201);
    const sub = `staff-${key}`;
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: key,
        email: `${key}@lfc.test`,
        role: null,
        roleKey: key,
        status: "active",
        auth0Id: sub,
      },
    });
    return ctx.asSub(sub);
  }

  const MOVED = [
    { resource: "lfc_order_settings", path: "/admin/order-cutoffs/general" },
    { resource: "lfc_order_settings", path: "/admin/customer-cancellation" },
    { resource: "lfc_order_opening", path: "/admin/order-opening" },
  ] as const;

  it.each(MOVED)(
    "refuse $path à qui ne tient que `b2b_settings`, même en écriture",
    async ({ path }) => {
      const agent = await holderOf("reglages-plateforme", [
        { resource: "b2b_settings", action: "write" },
      ]);

      expect((await agent.get(path)).status).toBe(403);
    },
  );

  it.each(MOVED)("ouvre $path à qui tient $resource en lecture", async ({ resource, path }) => {
    const agent = await holderOf("lecteur", [{ resource, action: "read" }]);

    await agent.get(path).expect(200);
  });

  it("ne laisse pas l'heure limite ouvrir l'interrupteur, ni l'inverse", async () => {
    const limits = await holderOf("heure-limite", [
      { resource: "lfc_order_settings", action: "write" },
    ]);
    expect((await limits.patch("/admin/order-opening").send({})).status).toBe(403);

    const opening = await holderOf("ouverture", [
      { resource: "lfc_order_opening", action: "write" },
    ]);
    expect((await opening.get("/admin/order-cutoffs/general")).status).toBe(403);
  });

  it("refuse l'écriture à qui ne tient que la lecture", async () => {
    const agent = await holderOf("lecture-seule", [
      { resource: "lfc_order_settings", action: "read" },
      { resource: "lfc_order_opening", action: "read" },
    ]);

    expect((await agent.put("/admin/order-cutoffs/general").send({})).status).toBe(403);
    expect((await agent.patch("/admin/customer-cancellation").send({})).status).toBe(403);
    expect((await agent.patch("/admin/order-opening").send({})).status).toBe(403);
  });
});
