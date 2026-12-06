/**
 * E2E de **la matrice des rôles** : tous les rôles du catalogue (sept au
 * 2026-10-07), sur toutes les surfaces, en
 * vrai HTTP.
 *
 * La suite `staff-access` prouve que le mur existe ; celle-ci prouve qu'il est
 * posé **au bon endroit pour chacun**. Ce sont deux choses différentes : un
 * guard parfait sur un mappage faux ouvre une porte au mauvais métier, et rien
 * dans le code ne s'en aperçoit — c'est le risque nommé « élevé » dans le plan.
 *
 * Les attentes sont **dérivées de `ROLE_GRANTS`**, jamais recopiées. Un rôle
 * ajouté, une permission retirée, et ce fichier suit tout seul : sinon la
 * matrice du contrat et celle du test divergeraient, et c'est la seconde qu'on
 * croirait.
 *
 * Modèle : `documentation/droits-et-permissions/architecture-acces-staff.md` §4 et §5.
 */
import {
  hasStaffPermission,
  resolveStaffPermissions,
  staffPermission,
  staffRoleSchema,
  type StaffResource,
  type StaffRole,
} from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

/**
 * Une surface **en lecture** par ressource gardée.
 *
 * `me` en est absente : elle est réflexive et répond à tout le monde, la suite
 * `staff-access` s'en charge. `tech` aussi : aucune route ne la porte encore —
 * et l'inventer ici ferait passer un test sur une porte qui n'existe pas.
 */
const SURFACES: readonly { readonly resource: StaffResource; readonly path: string }[] = [
  { resource: "b2b_companies", path: "/admin/companies" },
  { resource: "b2b_orders", path: "/admin/orders" },
  { resource: "b2b_growth", path: "/admin/cockpit" },
  { resource: "b2b_appointments", path: "/admin/appointments?from=2026-08-01&to=2026-08-31" },
  { resource: "b2b_support", path: "/admin/support-requests" },
  { resource: "b2b_settings", path: "/admin/content/footer" },
  /**
   * Les RÉGLAGES DES COMMANDES (2026-10-13) — sortis de `b2b_settings`
   * (plan-reglages-commandes.md, §3.4, lot O1a).
   */
  { resource: "lfc_order_settings", path: "/admin/order-cutoffs/general" },
  { resource: "lfc_order_settings", path: "/admin/customer-cancellation" },
  { resource: "lfc_order_opening", path: "/admin/order-opening" },
  { resource: "staff_access", path: "/admin/staff-users" },
  /**
   * 🔴 La MÉDIATHÈQUE, ajoutée le 2026-09-23 — et la matrice l'a réclamée
   * d'elle-même : `communication` n'ouvrait aucune des sept surfaces
   * précédentes, donc « éprouve, pour chaque rôle, au moins une ouverture »
   * a rougi. Un rôle neuf sans surface éprouvée est un rôle dont on n'a
   * mesuré aucun périmètre.
   *
   * ⚠️ Elle porte aussi le seul RESSERREMENT de ce fichier : `commercial`,
   * `comptabilite` et `dev` s'y voient refuser la lecture, alors qu'ils
   * l'avaient sous `pim_catalog` jusqu'à ce jour-là.
   */
  { resource: "media_library", path: "/media" },
  /**
   * La VITRINE (2026-09-24) — sa propre ressource, pour que la communication
   * la compose sans ouvrir `b2b_settings` (boutique-rayon-layout.md, D7).
   */
  { resource: "b2b_storefront", path: "/admin/storefront" },
  /**
   * Le COMPTOIR (2026-09-25) — ce qu'un vendeur voit d'un client pour lui
   * vendre, sans la fiche (architecture-commande-au-comptoir.md).
   */
  { resource: "b2b_counter", path: "/admin/counter/customers" },
  /**
   * La SUPERVISION (2026-09-25) — la vue du jour, de la passation au retrait
   * (architecture-supervision-du-jour.md). Sans date, le jour courant du serveur.
   */
  { resource: "b2b_supervision", path: "/admin/supervision/day?date=2026-01-01" },
  /**
   * Les trois colonnes de la Supervision (2026-09-25) — les lectures des postes
   * rouvertes sous `b2b_supervision`, sans `b2b_orders` (plan §3).
   */
  { resource: "b2b_supervision", path: "/admin/supervision/preparation?date=2026-01-01" },
  { resource: "b2b_supervision", path: "/admin/supervision/handover?jour=2026-01-01" },
  /**
   * Les LIMITES DE PRIX (2026-09-26) — détachées de `b2b_pricing` : la
   * comptabilité les lit, le commercial non (limites-de-prix.md).
   */
  { resource: "lfc_price_limits", path: "/admin/pricing/floors?clientele=pro" },
  /**
   * La SURTAXE DE RETARD (2026-09-29) — sortie de `b2b_settings` : le
   * commercial, qui lit les réglages, ne la lit plus.
   */
  { resource: "b2b_late_fee", path: "/admin/order-late-fee" },
  /**
   * La LIVRAISON (2026-09-29, plan de tournée Q7/Q8) — la feuille de route
   * sortie de `b2b_orders`, et les réglages de la flotte et du départ.
   */
  { resource: "delivery_run_sheet", path: "/admin/delivery/run-sheet?day=2026-01-01" },
  { resource: "delivery_settings", path: "/admin/delivery/vehicles" },
  { resource: "delivery_settings", path: "/admin/delivery/departure" },
  /**
   * La DISPONIBILITÉ DE LA LIVRAISON (2026-10-10) — sortie de `b2b_settings`
   * avec l'écran des zones. `delivery_fee` n'a pas de lecture staff à
   * éprouver ici : les zones se lisent en public, seule l'écriture est murée.
   */
  { resource: "delivery_availability", path: "/admin/delivery-availability" },
  /**
   * COMPOSER LES TOURNÉES (2026-09-29, plan de tournée lot 3, Q12) — lecture
   * et écriture pour l'administrateur et le comptoir.
   */
  { resource: "delivery_rounds", path: "/admin/delivery/rounds?day=2026-01-01" },
  /**
   * LE CHARGEMENT (2026-09-29, plan de tournée lot 4, Q21) — lecture et
   * écriture pour l'administrateur et le comptoir.
   */
  { resource: "delivery_loading", path: "/admin/delivery/loading?day=2026-01-01" },
];

/** Le produit cartésien rôle × surface : tout ce qu'il y a à vérifier. */
const CASES = staffRoleSchema.options.flatMap((role) =>
  SURFACES.map(({ resource, path }) => ({
    role,
    resource,
    path,
    // La vérité vient du contrat, pas d'une table recopiée à la main.
    allowed: hasStaffPermission(
      resolveStaffPermissions(role, []),
      staffPermission(resource, "read"),
    ),
  })),
);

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
});

/** Sème une personne de ce rôle, déjà entrée, et rend son agent HTTP. */
async function asRole(role: StaffRole): Promise<ReturnType<E2eContext["asSub"]>> {
  const sub = `staff-${role}`;
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: role,
      email: `${role}@lfc.test`,
      role,
      status: "active",
      auth0Id: sub,
    },
  });
  return ctx.asSub(sub);
}

describe("la matrice des rôles, éprouvée route par route", () => {
  it.each(CASES.filter((entry) => entry.allowed))("$role LIT $resource", async ({ role, path }) => {
    const agent = await asRole(role);

    await agent.get(path).expect(200);
  });

  it.each(CASES.filter((entry) => !entry.allowed))(
    "$role se voit REFUSER $resource",
    async ({ role, path }) => {
      const agent = await asRole(role);

      const response = await agent.get(path);

      // 403, jamais 404 : une route mal orthographiée rendrait ce test vert
      // sans rien prouver.
      expect(response.status).toBe(403);
    },
  );
});

describe("la matrice des rôles — l'écriture se déduit du verbe", () => {
  /**
   * Le cas qui compte : une ressource qu'un rôle **lit** sans pouvoir
   * l'**écrire**. C'est là que le guard travaille vraiment — la même route, le
   * même périmètre, et seule l'intention du verbe les sépare.
   */
  it("laisse le commercial lire les réglages mais pas les écrire", async () => {
    // Reporté sur le pied de page le 2026-10-13 : les heures limites ont
    // quitté `b2b_settings` (plan-reglages-commandes.md, O1a).
    const agent = await asRole("commercial");

    await agent.get("/admin/content/footer").expect(200);

    const response = await agent.put("/admin/content/footer").send({});
    expect(response.status).toBe(403);
  });

  it("laisse l'administrateur écrire là où le commercial ne peut que lire", async () => {
    // Le pendant : sans lui, un `403` universel sur cette route passerait le
    // test précédent pour la mauvaise raison.
    const agent = await asRole("admin");

    const response = await agent.put("/admin/content/footer").send({});
    expect(response.status).not.toBe(403);
  });

  it("laisse le commercial lire l'heure limite et l'ouverture, sans les écrire", async () => {
    // Plan-reglages-commandes.md §3.5 (vitruve S5) : il doit pouvoir dire à
    // un client si la boutique est ouverte, pas la fermer.
    const agent = await asRole("commercial");

    await agent.get("/admin/order-cutoffs/general").expect(200);
    await agent.get("/admin/order-opening").expect(200);
    expect((await agent.put("/admin/order-cutoffs/general").send({})).status).toBe(403);
    expect((await agent.patch("/admin/order-opening").send({})).status).toBe(403);
    expect((await agent.patch("/admin/customer-cancellation").send({})).status).toBe(403);
  });

  it("laisse l'administrateur écrire l'heure limite et l'ouverture", async () => {
    const agent = await asRole("admin");

    expect((await agent.put("/admin/order-cutoffs/general").send({})).status).not.toBe(403);
    expect((await agent.patch("/admin/order-opening").send({})).status).not.toBe(403);
  });
});

describe("la matrice des rôles — la couverture est complète", () => {
  it("éprouve tous les rôles du catalogue", () => {
    // Un rôle ajouté au contrat sans surface éprouvée passerait inaperçu : ce
    // test échoue tant qu'il n'apparaît pas dans les cas ci-dessus.
    const covered = new Set(CASES.map((entry) => entry.role));

    expect([...covered].sort()).toEqual([...staffRoleSchema.options].sort());
  });

  it("éprouve, pour chaque rôle, au moins une ouverture", () => {
    // Un rôle qui ne verrait que des refus ne prouverait pas qu'il opère : on
    // aurait mesuré un mur, pas un périmètre.
    for (const role of staffRoleSchema.options) {
      const mine = CASES.filter((entry) => entry.role === role);

      expect(mine.some((entry) => entry.allowed)).toBe(true);
    }
  });

  it("éprouve au moins un refus pour chaque rôle SAUF l'administrateur", () => {
    // `admin` n'a aucun refus, et c'est le modèle qui le veut : il a tout.
    // L'exiger de lui aussi aurait fait échouer un test pour une vérité — la
    // pire façon de perdre confiance dans une suite.
    for (const role of staffRoleSchema.options.filter((entry) => entry !== "admin")) {
      const mine = CASES.filter((entry) => entry.role === role);

      expect(mine.some((entry) => !entry.allowed)).toBe(true);
    }

    // Et on fige le fait lui-même : le jour où `admin` perd une ressource, c'est
    // une décision, pas un accident — ce test doit alors être relu.
    const adminRefusals = CASES.filter((entry) => entry.role === "admin" && !entry.allowed);
    expect(adminRefusals).toEqual([]);
  });
});
