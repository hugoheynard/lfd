/**
 * E2E de la **vitrine publique** — la seule surface catalogue servie sans jeton.
 *
 * Ce qu'aucun test unitaire ne prouverait : ce qui franchit réellement la
 * frontière. La vue est neuve et étroite à dessein, et un champ ajouté par
 * mégarde serait public le jour du déploiement — d'où un test qui énumère les
 * clés au lieu de vérifier celles qu'il attend.
 */
import type { ShopCatalogueView, ShopQuoteView } from "@lfd/contracts";
import request from "supertest";

import { ProductMediaChangedFact } from "../src/pim/channels/b2b-platform/products/product-media-changed.fact.js";
import { UuidV7Generator } from "../src/platform/id/uuid-generator.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { DurablePublisher } from "../src/platform/outbox/durable-publisher.js";
import { deliverAsFacts } from "./catalog-facts-delivery.js";
import { CATEGORY, PUBLIC_LABEL, snapshotOf } from "./catalog-ingest-fixtures.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { InMemoryPublicShelf } from "../src/lafoliecoffee/catalog/application/__tests__/public-shelf-doubles.js";
import { PublicShelfStateReader } from "../src/lafoliecoffee/catalog/domain/ports/public-shelf-state.reader.js";
import { ShelfPurge } from "../src/lafoliecoffee/shared/shelf-changes/domain/ports/shelf-purge.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { lightPublicShelf } from "./public-shelf-switch.js";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

let ctx: E2eContext;

/** L'état du rayon public (C3), éteint par défaut comme l'objet ; un test l'allume. */
const publicShelf = new InMemoryPublicShelf();

beforeAll(async () => {
  // Le staff pose les promotions par leur écran (L12) : son jeton est doublé.
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: PublicShelfStateReader, value: publicShelf },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  publicShelf.enabled = false;
  // Cette suite décrit ce qu'une vitrine montre : elle part d'un catalogue vide
  // pour que le semis du harnais ne se mêle pas à ce qu'elle sème elle-même.
  await ctx.prisma.catalogPriceHistory.deleteMany();
  await ctx.prisma.catalogItem.deleteMany();
  await ctx.prisma.catalogCategory.deleteMany();
});

const SHOT = {
  url: "https://media.example/croissant.jpg",
  alt: "Un croissant doré",
  width: 800,
  height: 800,
};

/** Le catalogue du référentiel, livré en faits (X1, 2026-10-17 : le push n'écrit plus). */
function push(products: Parameters<typeof snapshotOf>[0]): Promise<void> {
  return deliverAsFacts(ctx, snapshotOf(products));
}

/** Sans jeton : c'est tout l'objet de cette route. */
const shop = () => request(ctx.app.getHttpServer()).get("/shop/catalogue");

/**
 * La vitrine, **typée**.
 *
 * `supertest` rend un corps `any`, et un `any` qui circule dans un test laisse
 * la vue dériver sans que rien ne rougisse : un champ renommé au contrat ne
 * casserait que l'assertion qui le nomme, pas les autres.
 */
async function catalogue(): Promise<ShopCatalogueView> {
  const response = await shop();
  return response.body as ShopCatalogueView;
}

describe("la vitrine publique", () => {
  it("répond SANS jeton — on visite avant de s'identifier", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);

    const { status } = await shop();

    expect(status).toBe(200);
    expect((await catalogue()).items).toHaveLength(1);
  });

  it("rend la ligne de vitrine et le packshot reçus du référentiel", async () => {
    await push([
      { sku: "VIE-001", priceMillicents: 140_000, note: "Tourage patient", image: SHOT },
    ]);

    expect((await catalogue()).items[0]).toMatchObject({
      name: "Produit VIE-001",
      note: "Tourage patient",
      image: SHOT,
      // 🔴 L'étiquette publique, PAS le prix pro poussé juste au-dessus. Les
      // deux sont dans le miroir ; la vitrine sans jeton ne sert que le premier.
      unitPriceMillicents: PUBLIC_LABEL.htMillicents,
      vatRatePercent: PUBLIC_LABEL.vatRatePercent,
      shelfId: CATEGORY.id,
      isFeatured: false,
      audience: "both",
    });
  });

  it("dit l'unité de vente d'une pièce : à la pièce, sans pas ni minimum", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);

    expect((await catalogue()).items[0]).toMatchObject({
      saleUnit: "piece",
      weightStepGrams: null,
      weightMinGrams: null,
    });
  });

  it("dit l'unité, le pas et le minimum d'un article au poids (P4)", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);
    await ctx.prisma.catalogItem.update({
      where: { sku: "VIE-001-1" },
      data: { saleUnit: "weight", weightStepGrams: 50, weightMinGrams: 200 },
    });

    expect((await catalogue()).items[0]).toMatchObject({
      sku: "VIE-001-1",
      saleUnit: "weight",
      weightStepGrams: 50,
      weightMinGrams: 200,
    });
  });

  /**
   * Régression : le contrat de la médiathèque repliait une alternative absente
   * sur l'URL du fichier, et les copies `catalog_items` l'ont gardée. Un
   * lecteur d'écran lisait l'adresse ; la copie est servie VIDE (2026-10-26).
   */
  it("sert vide une alternative qui n'est que l'URL de l'image", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: { ...SHOT, alt: SHOT.url } }]);
    const row = await ctx.prisma.catalogItem.findFirstOrThrow({ select: { imageAlt: true } });
    expect(row.imageAlt).toBe(SHOT.url);

    const item = (await catalogue()).items[0];

    expect(item?.image).toMatchObject({ url: SHOT.url, alt: "" });
  });

  /**
   * 🔴 **Le SKU du PRODUIT, jamais celui de la déclinaison.** C'est celui
   * qu'acceptent la commande et le devis, et celui qui est écrit dans les
   * commandes passées. Servir `VIE-001-1` ici rendrait un panier que la caisse
   * refuse.
   */
  it("expose le SKU du PRODUIT, celui que la caisse accepte", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);

    expect((await catalogue()).items[0]?.sku).toBe("VIE-001-1");
  });

  /**
   * 🔴 **Ce qui ne franchit PAS la frontière.** Le miroir porte le prix reçu À
   * CÔTÉ du prix décidé, qui a décidé et quand, la date de réception, l'aveu
   * qu'une liste d'allergènes est amputée. L'écart entre les deux prix EST la
   * négociation : un visiteur anonyme n'a rien à en savoir.
   *
   * Les clés sont ÉNUMÉRÉES et non vérifiées une à une : un champ ajouté par
   * mégarde à la vue serait public le jour du déploiement, et seul un test qui
   * compte les clés l'attrape.
   */
  it("ne laisse passer que ce qu'une vitrine montre", async () => {
    await push([
      {
        sku: "VIE-001",
        priceMillicents: 140_000,
        allergenLabels: { labels: [{ category: "gluten", label: "Gluten" }], incomplete: false },
        allergenTexts: { fr: { contains: ["Gluten"], mayContain: [] } },
      },
    ]);

    const body = await catalogue();
    // ⚠️ **Un élargissement ASSUMÉ** (2026-09-24, lot 3 des opérations datées) :
    // les opérations MONTRÉES — nom, dates, articles —, c'est-à-dire ce que
    // l'annonce affiche déjà en vitrine. Une opération en préparation n'y est
    // jamais : hors fenêtre, la liste est vide.
    expect(Object.keys(body).sort()).toEqual(["items", "operations", "shelves"]);
    expect(Object.keys(body.items[0] ?? {}).sort()).toEqual([
      // ⚠️ **Un élargissement ASSUMÉ** (2026-10-27, Hugo —
      // `documentation/pim/data-model/05-allergenes-gs1-inco.md`) : l'état et les
      // LIBELLÉS des allergènes et des traces, dus au client avant l'achat
      // (règlement (UE) 1169/2011). Ni code, ni aveu d'incomplétude : la
      // forme du bloc est énumérée juste en dessous.
      "allergens",
      // ⚠️ **Un élargissement ASSUMÉ** (2026-10-18, Hugo, option a de B1 —
      // `documentation/webhooks/vitrine.md` §4 décision 5) : à qui
      // l'article se vend, `public` ou `both` sur cette route — « aussi pour
      // les professionnels ». Rien que le rayon pro ne montre déjà.
      "audience",
      // ⚠️ **Un élargissement ASSUMÉ** (décidé par Hugo le 2026-11-25) : la
      // description longue de la fiche, texte éditorial que la page produit
      // affiche sous la ligne courte. Rien qui ne soit déjà publié sur la fiche.
      "description",
      "image",
      "isFeatured",
      // ⚠️ **Un élargissement ASSUMÉ** (2026-10-29, Hugo — M2 de
      // `documentation/catalogue/la-quantite-minimale.md`) : la quantité
      // minimale en pièces, déjà résolue pour qui regarde — ce que le
      // sélecteur affichera et ce que la commande refusera (M4). Toujours
      // émise, `null` sans minimum.
      "minQuantity",
      "name",
      "note",
      // ⚠️ **Un élargissement ASSUMÉ** (`documentation/catalogue/plan-multiple-de-commande.md`) :
      // le pas de l'audience servie, que le sélecteur de la boutique applique
      // comme il applique déjà `minQuantity`. Rien de réservé au pro.
      "orderMultiple",
      // ⚠️ **Un élargissement ASSUMÉ** (2026-10-28, Hugo —
      // `documentation/pricing/saisie/saisir-un-prix.md`) : les deux prix au kilo
      // SAISIS, informatifs, chacun nommé par son unité ; l'écran choisit
      // l'assiette. Le pro HT n'est pas un secret : le tarif pro de base est
      // déjà public (`?audience=pro`, 2026-10-19).
      "proPricePerKgMillicents",
      "publicPricePerKgTtcCents",
      // ⚠️ **Un élargissement ASSUMÉ** (2026-10-28, P4 de
      // `documentation/pricing/vente-au-poids.md`) : l'unité de vente,
      // le pas et le minimum — ce que la fiche affiche et ce que la commande
      // refuserait de toute façon. Toujours émis, `null` pour une pièce.
      "saleUnit",
      "shelfId",
      "sku",
      // La VIGNETTE DE RAYON (v10, 2026-09-23). Ajoutée délibérément et non par
      // mégarde : c'est ce qu'un visiteur voit d'abord, en rayon, et elle ne
      // porte rien de plus qu'une URL publique — le même degré d'exposition que
      // `image`, qui la précède depuis toujours.
      "thumbnail",
      "unitPriceMillicents",
      // ⚠️ **Un élargissement ASSUMÉ** (2026-09-21, D13) : le rayon public
      // affiche le TTC, et le calculer au front l'aurait fait diverger du
      // panier d'un centime. Ce qui franchit n'est pas un secret — c'est le
      // prix de l'étiquette —, et cette liste est ce qui a rendu la décision
      // visible au lieu de la laisser passer.
      "unitPriceTtcCents",
      "vatRatePercent",
      "weightMinGrams",
      "weightStepGrams",
    ]);
    expect(Object.keys(body.items[0]?.allergens ?? {}).sort()).toEqual([
      "contains",
      "mayContain",
      "state",
    ]);
    expect(Object.keys(body.shelves[0] ?? {}).sort()).toEqual(["id", "name", "position"]);
  });

  /**
   * 🔴 **Régression inversée le 2026-09-21.** Ce test exigeait le contraire :
   * la vitrine servait le prix décidé ici, « pas celui du référentiel ». Il
   * décrivait un défaut plutôt qu'une règle, et personne ne le voyait tant
   * qu'un seul prix circulait.
   *
   * Le prix posé sur la plateforme est le tarif du **canal professionnel** — il
   * naît d'une négociation, d'une mercuriale, d'un geste commercial. Le servir à
   * un visiteur anonyme lui applique une décision qui n'est pas la sienne, et
   * fait fuir vers le public un écart qui est précisément ce que la vitrine ne
   * doit pas laisser voir.
   */
  it("🔴 IGNORE le prix décidé pour le pro — il n'est pas l'étiquette publique", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);
    await ctx.prisma.catalogItemOverride.create({
      data: { sku: "VIE-001-1", priceMillicents: 120_000, decidedBy: "cecile" },
    });

    const body = await catalogue();
    expect(body.items[0]?.unitPriceMillicents).toBe(PUBLIC_LABEL.htMillicents);
    // Ni le tarif négocié, ni le prix pro du référentiel : l'écart entre les
    // deux EST la négociation, et rien de tout ça ne franchit la frontière.
    expect(JSON.stringify(body)).not.toContain("120000");
    expect(JSON.stringify(body)).not.toContain("140000");
  });

  it("ne montre pas un article masqué AU PUBLIC", async () => {
    await push([
      { sku: "VIE-001", priceMillicents: 140_000 },
      { sku: "VIE-002", priceMillicents: 160_000 },
    ]);
    await ctx.prisma.catalogItemOverride.create({
      data: { sku: "VIE-002-1", isHiddenPublic: true },
    });

    expect((await catalogue()).items.map((item) => item.sku)).toEqual(["VIE-001-1"]);
  });

  /**
   * 🔴 **Le pendant, et c'est lui qui prouve le découpage** (2026-09-21).
   *
   * Ce cas lisait `isHidden` et attendait la même chose : masquer retirait des
   * DEUX boutiques, faute d'en avoir deux. Sans ce second cas, remettre les deux
   * drapeaux sur une seule colonne repasserait au vert — et le conditionnement
   * de quarante pièces qu'on retire de la vitrine publique disparaîtrait aussi
   * du catalogue des pros, qui est le seul à qui il s'adresse.
   */
  it("🔴 montre encore un article masqué au PRO — ce sont deux décisions", async () => {
    await push([
      { sku: "VIE-001", priceMillicents: 140_000 },
      { sku: "VIE-002", priceMillicents: 160_000 },
    ]);
    await ctx.prisma.catalogItemOverride.create({
      data: { sku: "VIE-002-1", isHidden: true },
    });

    expect((await catalogue()).items.map((item) => item.sku)).toEqual(["VIE-001-1", "VIE-002-1"]);
  });

  /**
   * 🔴 **Ce test disait l'inverse jusqu'au 2026-09-06**, et il documentait un
   * défaut comme une règle : « le lecteur retombe sur le taux de sa famille tant
   * que tous les articles n'ont pas reçu le leur ». C'était le repli de
   * transition de `billableRate`, dont la note annonçait elle-même le retrait.
   *
   * Un article sans taux PROPRE n'est pas vendable, quoi que porte sa famille.
   * L'héritage a bien lieu — mais dans le PIM, à la projection, une fois par
   * push et tracé. Le rejouer ici à chaque facturation, contre la copie miroir
   * de la famille, faisait facturer un taux que personne n'avait posé sur cet
   * article et que rien ne signalait.
   *
   * La famille de ce test EST réglée (`CATEGORY.vatRatePercent`) : c'est
   * exactement le cas que l'ancien repli couvrait, et celui-ci le refuse.
   */
  it("ne vend pas un article sans taux, même quand sa famille en a un", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000, vatRatePercent: null }]);

    const body = await catalogue();
    expect(body.items).toEqual([]);
  });

  it("ne montre pas un article retiré du référentiel", async () => {
    await push([
      { sku: "VIE-001", priceMillicents: 140_000 },
      { sku: "VIE-002", priceMillicents: 160_000 },
    ]);
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);

    expect((await catalogue()).items.map((item) => item.sku)).toEqual(["VIE-001-1"]);
  });

  /**
   * Un rayon vide n'est pas une famille de moins au catalogue : c'est une
   * pastille sur laquelle un client clique pour ne rien voir.
   */
  it("ne range que les rayons réellement peuplés", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);

    const body = await catalogue();
    expect(body.shelves).toEqual([{ id: CATEGORY.id, name: CATEGORY.name, position: 0 }]);
  });

  it("rend une vitrine vide sans tomber, quand rien n'est en vente", async () => {
    const { status } = await shop();

    expect(status).toBe(200);
    expect(await catalogue()).toEqual({
      shelves: [],
      items: [],
      operations: [],
    });
  });
});

/**
 * **La vitrine tarife** — le rayon annonce ce que la caisse facturera.
 *
 * Elle a servi le prix **canonique** jusqu'au 2026-09-09 : une promotion
 * publique était invisible au rayon et n'apparaissait qu'au panier. L'écart
 * était dans le sens agréable — 2,00 € affiché, 1,80 € facturé — donc personne
 * ne réclamait ; mais **une promotion qu'on ne voit pas ne fait pas vendre**.
 * C'est un trou commercial, pas une divergence d'écran (R22).
 */
describe("la vitrine publique sert le prix RÉSOLU", () => {
  /**
   * Une décision publique sur tout le catalogue. Une BAISSE est une promotion,
   * posée à l'écran Promotions depuis L12 (c'était une règle d'étage
   * promotion) ; une HAUSSE n'en est pas une — elle reste une règle de prix,
   * d'étage `geste`, posée en direct.
   *
   * `ctx.reset()` vide le cache des matériaux (`e2e-harness.ts`), donc un semis
   * direct est vu par la lecture suivante — sans quoi ces cas passeraient au
   * vert sur les matériaux du test d'avant.
   */
  async function seedRule(over: {
    id: string;
    direction: "increase" | "decrease";
    bp: number;
  }): Promise<unknown> {
    if (over.direction === "decrease") {
      // 🔴 « tout le monde » : c'est TOUT le sujet. Une promotion publique ne
      // demande aucun client, et s'applique à un visiteur.
      return posePromotion(
        ctx.asSub(E2E_STAFF_SUB),
        promotionTerms({
          internalName: over.id,
          label: { fr: over.id, en: null, it: null },
          effect: { kind: "percent_off", value: over.bp },
          validFrom: daysAgo(10),
        }),
      );
    }
    return ctx.prisma.priceRule.create({
      data: {
        id: over.id,
        stage: "geste",
        nature: "alter",
        scopeType: "global",
        scopeId: null,
        audienceType: "all",
        audienceId: null,
        minQuantity: null,
        direction: over.direction,
        mode: "percent",
        value: over.bp,
        validFrom: new Date("2020-01-01T00:00:00.000Z"),
        validTo: null,
        label: over.id,
        stacksOverMercuriale: false,
        createdBy: "e2e",
      },
    });
  }

  /**
   * Régression R22 : la promotion publique n'apparaissait qu'au panier.
   *
   * Le rayon servait `unitPriceMillicents` du miroir — le canonique, jamais
   * résolu — parce qu'une justification du contrat affirmait « elle est
   * publique, donc sans client ». Un prix NÉGOCIÉ exige un client ; une
   * promotion publique, non (fix 2026-09-09).
   */
  it("🔴 montre la promotion au rayon, et barre le tarif", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 200_000 }]);
    await seedRule({ id: "promo_publique", direction: "decrease", bp: 1_000 });

    const body = await catalogue();

    // -10 % sur l'ÉTIQUETTE publique — 236 967 mc, pas les 200 000 du prix pro
    // poussé au-dessus : la promotion s'applique à ce que la vitrine sert.
    expect(body.items[0]?.unitPriceMillicents).toBe(213_270);
    expect(body.items[0]?.catalogPriceMillicents).toBe(PUBLIC_LABEL.htMillicents);
    // Régression (2026-11-01) : le particulier lisait le HT barré sous un prix
    // TTC. Le tarif TTC barré est l'étiquette saisie, pas un HT reconverti.
    expect(body.items[0]?.catalogPriceTtcCents).toBe(PUBLIC_LABEL.ttcCents);
  });

  /**
   * 🔴 **Barré seulement vers le BAS.**
   *
   * Un prix résolu peut monter au-dessus du tarif — une altération `increase`,
   * une règle `replace` posée plus haut, ou un plancher qui relève. Sur le
   * prédicat « les deux diffèrent », la vitrine aurait barré le prix le plus
   * BAS et affiché une référence mensongère sur une page publique. Le prix servi
   * suit dans les deux sens ; la rature, elle, exige une baisse.
   */
  it("🔴 ne barre RIEN quand le prix résolu monte", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 200_000 }]);
    await seedRule({ id: "supplement", direction: "increase", bp: 1_000 });

    const body = await catalogue();

    expect(body.items[0]?.unitPriceMillicents).toBe(260_664);
    expect(body.items[0]?.catalogPriceMillicents).toBeUndefined();
    expect(body.items[0]?.catalogPriceTtcCents).toBeUndefined();
  });

  /**
   * **La parité, et c'est elle qui vaut le lot.** Ce que le rayon annonce est ce
   * que le devis chiffre — deux routes, un seul fabricant de prix. Tant qu'elles
   * en avaient deux, l'une a oublié ce que l'autre faisait.
   */
  it("annonce au rayon le prix que le devis chiffre", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 200_000 }]);
    await seedRule({ id: "promo_parite", direction: "decrease", bp: 1_000 });

    const rayon = (await catalogue()).items[0]?.unitPriceMillicents;
    const devis = jsonBody<ShopQuoteView>(
      await request(ctx.app.getHttpServer())
        .post("/shop/quote")
        .send({ lines: [{ sku: "VIE-001-1", quantity: 1 }], fulfillment: null })
        .expect(200),
    );

    expect(rayon).toBe(213_270);
    expect(devis.lines[0]?.unitPriceMillicents).toBe(rayon);
  });
});

/**
 * **Changer une photo sans republier le catalogue.**
 *
 * 🔴 Seul ce niveau prouve ce que Hugo a demandé. Les cas unitaires doublent
 * le bus : ils montrent qu'un abonné bien appelé fait ce qu'il faut, jamais
 * qu'il est appelé. Ici le fait part du référentiel, traverse le bus de la
 * plateforme, et le commerce écrit — sans qu'aucun des deux ne connaisse
 * l'autre.
 *
 * « Je ne veux pas republier pour les images » (2026-09-23).
 */
describe("la photo arrive sans push", () => {
  const VIGNETTE = "https://media.example/vignette.jpg";
  let gesture = 0;

  /**
   * Écrit le fait comme le référentiel l'écrit — dans une unité de travail,
   * par la boîte d'envoi (lot E5, 2026-10-10) — puis attend sa livraison.
   */
  async function announce(
    productId: string,
    image: ProductMediaChangedFact["image"],
    thumbnail: ProductMediaChangedFact["thumbnail"],
    gestureId?: string,
  ): Promise<void> {
    gesture += 1;
    const fact = new ProductMediaChangedFact(
      productId,
      gestureId ?? `geste_${String(gesture)}`,
      image,
      thumbnail,
    );
    await ctx.app
      .get(UnitOfWork)
      .run(() => ctx.app.get(DurablePublisher).publish(fact.durableFact()));
    await ctx.drain();
  }

  it("projette les visuels d'une fiche sur toutes ses déclinaisons", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: SHOT }]);
    // Ce que la boutique sert AVANT : le packshot du push, pas de vignette.
    expect((await catalogue()).items[0]?.thumbnail).toBeNull();

    // Le référentiel annonce des visuels neufs. Aucun push entre les deux.
    // L'abonné tourne HORS de la requête : `announce` attend la livraison,
    // sans quoi le cas éprouverait un état antérieur à la projection.
    await announce("prd_VIE-001", SHOT, { url: VIGNETTE, alt: "Serré", width: 720, height: 540 });

    const after = await catalogue();
    expect(after.items[0]?.thumbnail?.url).toBe(VIGNETTE);
    expect(after.items[0]?.image?.url).toBe(SHOT.url);
  });

  it("EFFACE en boutique un visuel que le référentiel ne porte plus", async () => {
    // Laisser l'ancien ferait vendre sous une photo que la fiche ne désigne
    // plus, et personne ne saurait d'où elle vient.
    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: SHOT }]);

    await announce("prd_VIE-001", null, null);

    expect((await catalogue()).items[0]?.image).toBeNull();
  });

  it("ne crée AUCUN article pour un produit que le commerce ne connaît pas", async () => {
    // Un article naît d'un push, pas d'une projection : en créer un ici ferait
    // entrer en vente une référence sans prix ni TVA.
    await push([{ sku: "VIE-001", priceMillicents: 140_000 }]);

    await announce("prd_JAMAIS_POUSSE", SHOT, null);

    expect((await catalogue()).items).toHaveLength(1);
  });

  /**
   * ⚠️ Le PUSH répare, et il gagne : un instantané ingéré après une projection
   * réécrit les colonnes avec ce qu'il portait. C'est correct au sens du
   * modèle — l'instantané dit ce que le catalogue ÉTAIT — et c'est le couple
   * assumé : la projection sert la FRAÎCHEUR, le push la RÉPARATION.
   *
   * Ce cas fige ce comportement plutôt que de le laisser se découvrir en
   * production, où il se lirait comme un défaut.
   */
  it("laisse un push ÉCRASER une projection — c'est la réparation", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: SHOT }]);
    await announce("prd_VIE-001", SHOT, { url: VIGNETTE, alt: "Serré", width: 720, height: 540 });

    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: SHOT }]);

    expect((await catalogue()).items[0]?.thumbnail).toBeNull();
  });

  /**
   * Défaut du 2026-10-10 (#12) : un fait ANCIEN rejoué après un plus récent
   * (le premier en échec, le second livré) remettait l'ancienne image.
   */
  it("🔴 garde l'image du geste le plus RÉCENT quand l'ancien arrive après", async () => {
    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: SHOT }]);
    // Le vrai générateur du référentiel : deux UUID v7 tirés dans l'ordre.
    const ids = new UuidV7Generator();
    const older = ids.next();
    const newer = ids.next();
    const OLD_SHOT = { ...SHOT, url: "https://media.example/ancien.jpg" };
    const NEW_SHOT = { ...SHOT, url: "https://media.example/recent.jpg" };

    await announce("prd_VIE-001", NEW_SHOT, null, newer);
    await announce("prd_VIE-001", OLD_SHOT, null, older);

    expect((await catalogue()).items[0]?.image?.url).toBe(NEW_SHOT.url);
    const row = await ctx.prisma.catalogItem.findFirstOrThrow({
      where: { productId: "prd_VIE-001" },
    });
    expect(row.visualsGestureId).toBe(newer);
  });

  it("applique un fait sur une ligne qui n'a encore aucun geste", async () => {
    // Toute ligne d'avant la colonne : `visuals_gesture_id` est nul.
    await push([{ sku: "VIE-001", priceMillicents: 140_000, image: SHOT }]);
    const before = await ctx.prisma.catalogItem.findFirstOrThrow({
      where: { productId: "prd_VIE-001" },
    });
    expect(before.visualsGestureId).toBeNull();
    const gesture = new UuidV7Generator().next();

    await announce("prd_VIE-001", null, null, gesture);

    expect((await catalogue()).items[0]?.image).toBeNull();
    const after = await ctx.prisma.catalogItem.findFirstOrThrow({
      where: { productId: "prd_VIE-001" },
    });
    expect(after.visualsGestureId).toBe(gesture);
  });
});

/**
 * Workers Cache (C3, `le-rayon-en-cache.md` § 3) : l'en-tête exact, à
 * travers le vrai middleware. Échoue si la vitrine s'offre à un cache partagé
 * drapeau éteint, ou si une purge passée pendant le calcul la laisse garder.
 */
describe("GET /shop/catalogue — Workers Cache", () => {
  it("drapeau éteint (le défaut) : l'en-tête privé du middleware, sans étiquette", async () => {
    const response = await shop().expect(200);

    expect(response.headers["cache-control"]).toBe("private, no-cache");
    expect(response.headers["cache-tag"]).toBeUndefined();
  });

  it("drapeau allumé : public 30 s, étiqueté rayon-public, vitrine publique et pro", async () => {
    lightPublicShelf(ctx, publicShelf);

    for (const path of ["/shop/catalogue", "/shop/catalogue?audience=pro&lang=en"]) {
      const response = await request(ctx.app.getHttpServer()).get(path).expect(200);
      expect(response.headers["cache-control"]).toBe("public, max-age=30");
      expect(response.headers["cache-tag"]).toBe("rayon-public");
    }
  });

  /** Régression : une purge en fond relisait « éteint » avant l'allumage, et la vitrine restait privée 5 s. */
  it("drapeau allumé juste après une purge en fond : la vitrine s'offre quand même", async () => {
    await ctx.app
      .get(ShelfPurge)
      .purge({ order: { kind: "all" }, windowOpenedAt: new Date(daysAgo(0)) });
    lightPublicShelf(ctx, publicShelf);

    const response = await shop().expect(200);

    expect(response.headers["cache-control"]).toBe("public, max-age=30");
  });

  it("objet en panne : la vitrine est servie, jamais gardée", async () => {
    lightPublicShelf(ctx, publicShelf);
    publicShelf.failure = "throws";

    try {
      const response = await shop().expect(200);
      expect(response.headers["cache-control"]).not.toContain("public");
    } finally {
      publicShelf.failure = null;
    }
  });
});
