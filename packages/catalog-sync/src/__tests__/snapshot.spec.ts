import {
  CATALOG_SNAPSHOT_VERSION,
  catalogSnapshotSchema,
  storedCatalogSnapshotSchema,
  syncVariantSchema,
} from "../snapshot.js";

/**
 * Ce que ces tests éprouvent, ce n'est pas Zod : c'est que **les refus promis par
 * la doc sont réellement des refus**. Chacun correspond à une phrase de
 * `documentation/catalogue/catalogue-synchronise.md` (§2, les formes du fil) — si
 * l'un tombe, c'est la doc qui ment.
 */

const variant = {
  // Traverse depuis la v7 : une règle de rang « déclinaison » vise cet
  // identifiant-là, et le SKU seul ne permettrait pas de la rattacher.
  id: "var_1",
  sku: "VIE-001-1",
  name: "Croissant",
  priceMillicents: 200,
  weightGrams: null,
  isDefault: true,
  position: 0,
  vatRatePercent: 5.5,
  // ⚠️ `publicTtcCents` n'est PAS le TTC de `priceMillicents` : celui-ci est le
  // prix PRO (l'étiquette diminuée du rapport), celui-là l'étiquette elle-même.
  // La fixture les fait volontairement diverger — deux valeurs égales auraient
  // laissé passer une confusion entre les deux.
  publicTtcCents: 250,
  publicByContext: {
    takeaway: { vatRatePercent: 5.5, htMillicents: 23_697 },
    eatIn: { vatRatePercent: 10, htMillicents: 22_727 },
  },
  allergens: ["AW"],
  allergenLabels: { labels: [{ category: "milk", label: "Lait" }], incomplete: false },
  // Traversent depuis la v13, informatifs ; `null` = non saisi.
  proPricePerKgMillicents: null,
  publicPricePerKgTtcCents: null,
  // L'unité de vente, depuis la v14 : à la pièce, sans pas ni minimum.
  saleUnit: "piece",
  weightMinGrams: null,
  weightStepGrams: null,
  minQuantities: { pro: null, public: null },
  orderMultiples: { pro: null, public: null },
  customRecipe: false,
  optionGroups: [],
};

const snapshot = {
  version: CATALOG_SNAPSHOT_VERSION,
  generatedAt: "2026-08-17T09:00:00+02:00",
  categories: [
    {
      id: "cat_vien",
      name: "Viennoiseries",
      slug: "viennoiseries",
      parentId: null,
      position: 0,
      vatRatePercent: 5.5,
      allergens: ["AW"],
    },
  ],
  products: [
    {
      id: "prd_1",
      sku: "VIE-001",
      name: "Croissant",
      categoryId: "cat_vien",
      kind: "daily",
      variants: [variant],
      // Traversent depuis la v8 : une vitrine montre une ligne et une pièce.
      note: "Tourage patient, beurre qui ne triche pas",
      thumbnail: null,
      image: {
        url: "https://media.example/croissant.jpg",
        alt: "Un croissant",
        width: 800,
        height: 800,
      },
      // Traverse depuis la v11 : le croissant est un article courant.
      operationOnly: false,
      // Traverse depuis la v12 : le croissant se conserve au sec.
      requiresCold: false,
    },
  ],
  // L'échelle traverse depuis la v7 — vide est le cas courant, et il est net.
  orderTimeLimits: [],
  // Traversent depuis la v11 — vide est le cas courant, et il est net.
  operations: [],
};

describe("catalogSnapshotSchema", () => {
  it("accepte un snapshot complet", () => {
    expect(catalogSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("refuse une version de format inconnue plutôt que d'ingérer à moitié", () => {
    // Dérivée, jamais écrite en dur : le test disait `2`, qui est devenu la
    // version COURANTE le jour où le taux est descendu sur l'article. Un
    // numéro figé finit toujours par désigner le présent.
    const future = { ...snapshot, version: CATALOG_SNAPSHOT_VERSION + 1 };

    expect(catalogSnapshotSchema.safeParse(future).success).toBe(false);
  });

  it("refuse un produit sans déclinaison — il n'y aurait rien à vendre", () => {
    const empty = {
      ...snapshot,
      products: [{ ...snapshot.products[0], variants: [] }],
    };

    expect(catalogSnapshotSchema.safeParse(empty).success).toBe(false);
  });

  it("refuse un instant d'émission sans fuseau", () => {
    const naive = { ...snapshot, generatedAt: "2026-08-17T09:00:00" };

    expect(catalogSnapshotSchema.safeParse(naive).success).toBe(false);
  });

  it("accepte un catalogue vide — une boutique peut n'avoir encore rien publié", () => {
    const nothing = { ...snapshot, categories: [], products: [] };

    expect(catalogSnapshotSchema.safeParse(nothing).success).toBe(true);
  });
});

describe("syncVariantSchema", () => {
  it("refuse une déclinaison sans prix, au lieu de la lire en gratuite", () => {
    const priceless: Record<string, unknown> = { ...variant };
    delete priceless.priceMillicents;

    expect(syncVariantSchema.safeParse(priceless).success).toBe(false);
  });

  it("accepte un prix pro `null` — pas vendable aux pros, jamais gratuit", () => {
    expect(syncVariantSchema.safeParse({ ...variant, priceMillicents: null }).success).toBe(true);
  });

  it("accepte un prix public `null` avec une carte de contextes vide", () => {
    const parsed = syncVariantSchema.safeParse({
      ...variant,
      publicTtcCents: null,
      publicByContext: {},
    });

    expect(parsed.success).toBe(true);
  });

  it("refuse un prix à virgule — l'argent est en centimes entiers", () => {
    expect(syncVariantSchema.safeParse({ ...variant, priceMillicents: 2.5 }).success).toBe(false);
  });

  it("refuse un prix négatif", () => {
    expect(syncVariantSchema.safeParse({ ...variant, priceMillicents: -1 }).success).toBe(false);
  });

  it("accepte un poids absent — tout ne se pèse pas", () => {
    expect(syncVariantSchema.safeParse({ ...variant, weightGrams: null }).success).toBe(true);
  });
});

describe("le taux de TVA de l’article", () => {
  /**
   * Depuis la v2, c'est l'ARTICLE qui porte son taux. Le rendre facultatif
   * aurait laissé un émetteur l'oublier, et le récepteur aurait facturé sur un
   * taux hérité d'une jointure — précisément ce que le déplacement corrige.
   */
  it("est obligatoire — un article muet sur sa TVA n’est pas un article", () => {
    const sansTaux: Record<string, unknown> = { ...variant };
    delete sansTaux["vatRatePercent"];

    expect(syncVariantSchema.safeParse(sansTaux).success).toBe(false);
  });

  /** `null` est une réponse : « famille non réglée », donc non vendable. */
  it("accepte `null`, qui dit « pas de taux » sans mentir", () => {
    expect(syncVariantSchema.safeParse({ ...variant, vatRatePercent: null }).success).toBe(true);
  });

  it("refuse un taux négatif", () => {
    expect(syncVariantSchema.safeParse({ ...variant, vatRatePercent: -1 }).success).toBe(false);
  });
});

describe("les allergènes de l’article", () => {
  /**
   * Les trois états doivent traverser le fil sans se confondre — c'est la seule
   * faute qui compte sur ce champ : un oubli de saisie affiché comme une
   * promesse au consommateur.
   */
  it("distingue « pas de fiche » de « fiche sans allergène »", () => {
    expect(syncVariantSchema.safeParse({ ...variant, allergens: null }).success).toBe(true);
    expect(syncVariantSchema.safeParse({ ...variant, allergens: [] }).success).toBe(true);

    const sansFiche = syncVariantSchema.parse({ ...variant, allergens: null });
    const ficheVide = syncVariantSchema.parse({ ...variant, allergens: [] });
    expect(sansFiche.allergens).toBeNull();
    expect(ficheVide.allergens).toEqual([]);
  });

  it("exige le champ : un article muet sur ses allergènes n’est pas un article sans allergène", () => {
    const muet: Record<string, unknown> = { ...variant };
    delete muet["allergens"];
    expect(syncVariantSchema.safeParse(muet).success).toBe(false);
  });

  it("refuse un code vide", () => {
    expect(syncVariantSchema.safeParse({ ...variant, allergens: [""] }).success).toBe(false);
  });
});

/**
 * **Les mentions d'étiquette, depuis la v5.** Le fil ne portait que des codes,
 * au motif que « la projection appartient à qui affiche ». Le motif est tombé :
 * le référentiel d'allergènes est devenu une donnée administrable du PIM, et le
 * récepteur n'a plus de quoi projeter (D6 de
 * `documentation/pim/data-model/05-allergenes-gs1-inco.md`).
 */
describe("les mentions d’étiquette de l’article", () => {
  it("exige le champ : un article muet dessus n’est pas un article sans allergène", () => {
    const muet: Record<string, unknown> = { ...variant };
    delete muet["allergenLabels"];

    expect(syncVariantSchema.safeParse(muet).success).toBe(false);
  });

  it("accepte `null`, qui suit « aucune fiche déclarée »", () => {
    expect(syncVariantSchema.safeParse({ ...variant, allergenLabels: null }).success).toBe(true);
  });

  it("accepte une liste VIDE et complète — la fiche affirme « aucun allergène »", () => {
    const vide = { ...variant, allergenLabels: { labels: [], incomplete: false } };

    expect(syncVariantSchema.safeParse(vide).success).toBe(true);
  });

  /**
   * Le drapeau est le cœur du champ. Sans lui, un article déclarant la seule
   * noix de coco voyagerait avec une liste vide qu'un écran lirait « sans
   * allergène » — c'est le défaut corrigé côté plateforme le 2026-08-31, et le
   * fil le rejouerait.
   */
  it("exige `incomplete` : une liste amputée ne peut pas se taire", () => {
    const sansAveu = { ...variant, allergenLabels: { labels: [] } };

    expect(syncVariantSchema.safeParse(sansAveu).success).toBe(false);
  });

  it("refuse une mention sans catégorie — la clé est ce qu’un écran groupe", () => {
    const orpheline = {
      ...variant,
      allergenLabels: { labels: [{ label: "Lait" }], incomplete: false },
    };

    expect(syncVariantSchema.safeParse(orpheline).success).toBe(false);
  });

  it("refuse un libellé vide — une mention muette ne s’imprime pas", () => {
    const muette = {
      ...variant,
      allergenLabels: { labels: [{ category: "milk", label: "" }], incomplete: false },
    };

    expect(syncVariantSchema.safeParse(muette).success).toBe(false);
  });
});

/**
 * **Régression : une arrivée en attente devenait illisible à chaque champ
 * ajouté.**
 *
 * L'inbox de revue garde un snapshot en `jsonb` jusqu'à ce qu'un humain le
 * valide, et cette attente traverse les déploiements. Le dépôt le revalidait
 * avec le schéma du FIL : ajouter `orderTimeLimit` a donc fait disparaître les
 * arrivées en attente — sans rien casser visiblement au déploiement, et donc
 * sans qu'on relie la cause à l'effet (constaté et corrigé le 2026-09-04).
 */
describe("l'éditorial et le visuel, depuis la v8", () => {
  /**
   * `null` n'est PAS la chaîne vide : rien n'a été saisi, ce qui n'est pas une
   * ligne effacée. L'écran de réception doit pouvoir dire lequel des deux vient
   * d'arriver, donc le fil doit pouvoir les distinguer.
   */
  it("accepte une fiche sans ligne ni visuel — le référentiel n'en impose aucun", () => {
    const bare = {
      ...snapshot,
      products: [{ ...snapshot.products[0], note: null, image: null, thumbnail: null }],
    };

    expect(catalogSnapshotSchema.safeParse(bare).success).toBe(true);
  });

  it("distingue une ligne ABSENTE d'une ligne vide", () => {
    const emptied = { ...snapshot, products: [{ ...snapshot.products[0], note: "" }] };

    expect(catalogSnapshotSchema.parse(emptied).products[0]?.note).toBe("");
    expect(catalogSnapshotSchema.parse(snapshot).products[0]?.note).not.toBeNull();
  });

  /**
   * Les deux dimensions ne servent qu'ensemble : sans elles, la grille ne peut
   * pas réserver la place du visuel et la vitrine saute au chargement. `null` =
   * pas mesuré, jamais zéro — d'où le refus.
   */
  it("refuse une dimension nulle plutôt que de la faire passer pour « pas mesuré »", () => {
    const flat = {
      ...snapshot,
      products: [
        {
          ...snapshot.products[0],
          image: { url: "https://media.example/x.jpg", alt: "", width: 0, height: 800 },
        },
      ],
    };

    expect(catalogSnapshotSchema.safeParse(flat).success).toBe(false);
  });

  it("refuse un visuel sans URL — il n'y aurait rien à afficher", () => {
    const noUrl = {
      ...snapshot,
      products: [
        { ...snapshot.products[0], image: { url: "", alt: "", width: null, height: null } },
      ],
    };

    expect(catalogSnapshotSchema.safeParse(noUrl).success).toBe(false);
  });

  /**
   * 🔴 Une arrivée mise en file AVANT la bascule doit rester lisible : elle se
   * relit « ni ligne ni visuel », ce qui est exact — elle n'en portait pas.
   */
  it("relit une arrivée d'avant la v8, qui n'en portait aucun", () => {
    const older = {
      ...snapshot,
      version: 7,
      products: [
        {
          id: "prd_1",
          sku: "VIE-001",
          name: "Croissant",
          categoryId: "cat_vien",
          kind: "daily",
          variants: [variant],
        },
      ],
    };

    const parsed = storedCatalogSnapshotSchema.safeParse(older);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.products[0]?.note).toBeUndefined();
  });
});

describe("storedCatalogSnapshotSchema — relire ce qu'on a stocké", () => {
  /** Un snapshot tel qu'une version ANTÉRIEURE du fil l'a écrit. */
  function v5(): Record<string, unknown> {
    const ancien = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    ancien["version"] = 5;
    delete ancien["orderTimeLimits"];
    const produits = ancien["products"] as { variants: Record<string, unknown>[] }[];
    for (const produit of produits) {
      for (const declinaison of produit.variants) {
        delete declinaison["id"];
      }
    }
    return ancien;
  }

  it("relit une arrivée d'une version antérieure, champs absents compris", () => {
    const parsed = storedCatalogSnapshotSchema.safeParse(v5());
    expect(parsed.success).toBe(true);
    expect(parsed.data?.products[0]?.variants[0]?.id).toBeUndefined();
    expect(parsed.data?.orderTimeLimits).toBeUndefined();
  });

  /**
   * 🔴 **Une v6 garde sa limite RÉSOLUE, que la v7 n'émet plus.**
   *
   * Une arrivée mise en file avant le déploiement porte la limite sur chaque
   * déclinaison ; la v7 la porte au niveau du snapshot, sous forme de règles.
   * Si le stockage cessait de relire l'ancien champ, valider cette arrivée-là
   * effacerait toutes les limites du catalogue — silencieusement, et sur la
   * seule règle qui refuse une commande en retard.
   */
  it("relit la limite résolue d'une arrivée v6", () => {
    const v6 = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    v6["version"] = 6;
    delete v6["orderTimeLimits"];
    const produits = v6["products"] as { variants: Record<string, unknown>[] }[];
    for (const produit of produits) {
      for (const declinaison of produit.variants) {
        delete declinaison["id"];
        declinaison["orderTimeLimit"] = { daysBefore: 1, time: "18:00", graceMinutes: 0 };
      }
    }

    const parsed = storedCatalogSnapshotSchema.safeParse(v6);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.products[0]?.variants[0]?.orderTimeLimit).toEqual({
      daysBefore: 1,
      time: "18:00",
      graceMinutes: 0,
    });
  });

  /**
   * Le schéma du FIL, lui, reste strict : un émetteur qui oublie un champ doit
   * échouer à l'émission, pas produire une arrivée dégradée. C'est toute la
   * raison d'avoir deux schémas plutôt qu'un seul assoupli.
   */
  it("laisse le schéma du fil REFUSER ce que le stockage accepte", () => {
    expect(catalogSnapshotSchema.safeParse(v5()).success).toBe(false);
  });

  /**
   * « Connue », pas « quelconque » : le but est de relire le passé, jamais de
   * deviner l'avenir. Une arrivée d'une version qu'on ne connaît pas reste
   * refusée, comme elle l'a toujours été.
   */
  it("refuse quand même une version inconnue", () => {
    expect(storedCatalogSnapshotSchema.safeParse({ ...snapshot, version: 99 }).success).toBe(false);
  });
});

describe("la vignette de rayon, depuis la v10", () => {
  /**
   * 🔴 Le rôle `thumbnail` existait au référentiel et ne traversait PAS. On
   * pouvait choisir « vignette de rayon (4/3) » à l'écran et rien ne se
   * passait, même après un push — un geste sans effet.
   */
  it("accepte une fiche qui en porte une, distincte du packshot", () => {
    const withThumb = {
      ...snapshot,
      products: [
        {
          ...snapshot.products[0],
          thumbnail: { url: "https://media.example/v.jpg", alt: "Serré", width: 720, height: 540 },
        },
      ],
    };

    expect(catalogSnapshotSchema.safeParse(withThumb).success).toBe(true);
  });

  /**
   * 🔴 Le schéma du fil reste STRICT : un émetteur qui oublie le champ doit
   * échouer à l'émission, pas produire une arrivée dégradée.
   */
  it("REFUSE une émission qui l'oublie", () => {
    const first = snapshot.products[0];
    const without: Record<string, unknown> = { ...first };
    delete without["thumbnail"];

    expect(catalogSnapshotSchema.safeParse({ ...snapshot, products: [without] }).success).toBe(
      false,
    );
  });

  /**
   * 🔴 Et le schéma STOCKÉ l'accepte absente — c'est lui qui relit les
   * livraisons en attente. Le rendre strict ferait DISPARAÎTRE de l'écran de
   * revue toute livraison mise en file avant la v10, sans rien casser
   * visiblement au déploiement.
   */
  it("relit une livraison d'AVANT la v10, mise en file et pas encore validée", () => {
    const first = snapshot.products[0];
    const older: Record<string, unknown> = { ...first };
    delete older["thumbnail"];

    const parsed = storedCatalogSnapshotSchema.safeParse({
      ...snapshot,
      version: 9,
      products: [older],
    });

    expect(parsed.success).toBe(true);
  });
});

describe("les opérations datées, depuis la v11", () => {
  /** Noël, tel que le référentiel l'envoie. Les dates ne sont comparées qu'au schéma. */
  const noel = {
    key: "noel-2026",
    name: { fr: "Noël", en: "Christmas" },
    lede: null,
    image: { url: "https://media.example/noel.jpg", alt: "Une bûche" },
    announceFrom: "2026-11-01T00:00:00+01:00",
    orderFrom: null,
    orderUntil: "2026-12-21T12:00:00+01:00",
    pickupFrom: "2026-12-20",
    pickupUntil: "2026-12-24",
    audience: "both",
    skus: ["VIE-001-1"],
  };

  const withNoel = { ...snapshot, operations: [noel] };

  it("accepte une opération et un article réservé aux opérations", () => {
    const bucheOnly = {
      ...withNoel,
      products: [{ ...snapshot.products[0], operationOnly: true }],
    };

    expect(catalogSnapshotSchema.safeParse(bucheOnly).success).toBe(true);
  });

  /**
   * 🔴 Le fil reste STRICT : un émetteur qui oublie les opérations doit
   * échouer à l'émission. Un tableau absent qu'on lirait « vide » ferait
   * marquer retirées toutes les opérations du commerce, sans rien dire.
   */
  it("REFUSE une émission sans `operations`", () => {
    const without: Record<string, unknown> = { ...withNoel };
    delete without["operations"];

    expect(catalogSnapshotSchema.safeParse(without).success).toBe(false);
  });

  it("REFUSE une émission dont un produit tait `operationOnly`", () => {
    const product: Record<string, unknown> = { ...snapshot.products[0] };
    delete product["operationOnly"];

    expect(catalogSnapshotSchema.safeParse({ ...withNoel, products: [product] }).success).toBe(
      false,
    );
  });

  it("refuse un jour de retrait qui n'est pas un jour `AAAA-MM-JJ`", () => {
    const shifted = { ...noel, pickupFrom: "2026-12-20T00:00:00Z" };

    expect(catalogSnapshotSchema.safeParse({ ...snapshot, operations: [shifted] }).success).toBe(
      false,
    );
  });

  it("refuse une clientèle hors des trois", () => {
    const everyone = { ...noel, audience: "tout-le-monde" };

    expect(catalogSnapshotSchema.safeParse({ ...snapshot, operations: [everyone] }).success).toBe(
      false,
    );
  });

  it("refuse un nom sans français — la langue source de l'annonce", () => {
    const english = { ...noel, name: { en: "Christmas" } };

    expect(catalogSnapshotSchema.safeParse({ ...snapshot, operations: [english] }).success).toBe(
      false,
    );
  });

  /**
   * 🔴 Une arrivée v10 mise en file AVANT le déploiement doit rester lisible :
   * la rendre illisible la ferait disparaître de l'écran de revue. Elle se lit
   * « ni opération ni article exclusif » — et les champs MANQUENT, sans valeur
   * de remplacement : c'est la version qui dit comment lire.
   */
  it("relit une arrivée v10 stockée, sans opérations ni drapeau", () => {
    const product: Record<string, unknown> = { ...snapshot.products[0] };
    delete product["operationOnly"];
    const v10: Record<string, unknown> = { ...snapshot, version: 10, products: [product] };
    delete v10["operations"];

    const parsed = storedCatalogSnapshotSchema.safeParse(v10);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.operations).toBeUndefined();
    expect(parsed.data?.products[0]?.operationOnly).toBeUndefined();
  });

  it("relit une arrivée v11 stockée, opérations comprises", () => {
    const parsed = storedCatalogSnapshotSchema.safeParse(withNoel);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.operations?.[0]?.skus).toEqual(["VIE-001-1"]);
  });
});

describe("le froid des produits (fil v12)", () => {
  it("accepte un produit qui demande le froid", () => {
    const cold = { ...snapshot, products: [{ ...snapshot.products[0], requiresCold: true }] };

    expect(catalogSnapshotSchema.safeParse(cold).success).toBe(true);
  });

  /** Le fil reste STRICT : un émetteur qui tait le froid échoue à l'émission. */
  it("REFUSE une émission dont un produit tait `requiresCold`", () => {
    const product: Record<string, unknown> = { ...snapshot.products[0] };
    delete product["requiresCold"];

    expect(catalogSnapshotSchema.safeParse({ ...snapshot, products: [product] }).success).toBe(
      false,
    );
  });

  /**
   * 🔴 Une arrivée v11 mise en file AVANT le déploiement reste lisible, et le
   * froid y MANQUE, sans valeur de remplacement : c'est la version qui dit
   * comment lire.
   */
  it("relit une arrivée v11 stockée, sans le froid", () => {
    const product: Record<string, unknown> = { ...snapshot.products[0] };
    delete product["requiresCold"];
    const v11 = { ...snapshot, version: 11, products: [product] };

    const parsed = storedCatalogSnapshotSchema.safeParse(v11);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.products[0]?.requiresCold).toBeUndefined();
  });
});

describe("le point focal, facultatif sur le fil (L4)", () => {
  const withImage = (image: Record<string, unknown>): Record<string, unknown> => ({
    ...snapshot,
    products: [{ ...snapshot.products[0], image }],
  });
  const base = { url: "https://media.example/c.jpg", alt: "Un croissant", width: 800, height: 600 };

  it("accepte un visuel qui porte son point focal", () => {
    const parsed = catalogSnapshotSchema.safeParse(
      withImage({ ...base, focal: { x: 0.2, y: 0.8 } }),
    );

    expect(parsed.success && parsed.data.products[0]?.image?.focal).toEqual({ x: 0.2, y: 0.8 });
  });

  it("refuse un point focal hors des fractions 0..1", () => {
    expect(
      catalogSnapshotSchema.safeParse(withImage({ ...base, focal: { x: 1.2, y: 0.5 } })).success,
    ).toBe(false);
  });

  /**
   * 🔴 Une livraison en attente reçue AVANT le point focal ne porte pas le
   * champ ; le schéma stocké réutilise celui du fil, et la rendre illisible la
   * ferait disparaître de l'écran de revue.
   */
  it("relit une livraison en attente dont le visuel n'a pas de point focal", () => {
    const parsed = storedCatalogSnapshotSchema.safeParse(withImage(base));

    expect(parsed.success).toBe(true);
  });
});

describe("le point focal de l'image d'opération, facultatif sur le fil (L10)", () => {
  /** Les dates ne sont comparées qu'au schéma. */
  const noel = {
    key: "noel-2026",
    name: { fr: "Noël" },
    lede: null,
    announceFrom: "2026-11-01T00:00:00+01:00",
    orderFrom: null,
    orderUntil: "2026-12-21T12:00:00+01:00",
    pickupFrom: "2026-12-20",
    pickupUntil: "2026-12-24",
    audience: "both",
    skus: [],
  };
  const withOperationImage = (image: Record<string, unknown>): Record<string, unknown> => ({
    ...snapshot,
    operations: [{ ...noel, image }],
  });
  const base = { url: "https://media.example/noel.jpg", alt: "Une bûche" };

  it("accepte une image d'opération qui porte son point focal", () => {
    const parsed = catalogSnapshotSchema.safeParse(
      withOperationImage({ ...base, focal: { x: 0.3, y: 0.6 } }),
    );

    expect(parsed.success && parsed.data.operations[0]?.image?.focal).toEqual({ x: 0.3, y: 0.6 });
  });

  it("refuse un point focal hors des fractions 0..1", () => {
    expect(
      catalogSnapshotSchema.safeParse(withOperationImage({ ...base, focal: { x: 0.5, y: -1 } }))
        .success,
    ).toBe(false);
  });

  it("relit une livraison en attente dont l'image d'opération n'a pas de point focal", () => {
    expect(storedCatalogSnapshotSchema.safeParse(withOperationImage(base)).success).toBe(true);
  });
});

/**
 * Les traces et la précaution (règle B, 2026-10-27) — ajoutées sans changer de
 * version : un fait durable émis avant elles se rejoue avec le sens d'avant.
 */
describe("les traces et la précaution de l’article", () => {
  it("lit un envoi d’avant les deux champs comme « on ne sait pas », sans précaution", () => {
    const parsed = syncVariantSchema.parse(variant);

    expect(parsed.mayContain).toBeNull();
    expect(parsed.allergensPrecautionary).toBe(false);
  });

  it("transporte les traces et la précaution quand elles sont servies", () => {
    const parsed = syncVariantSchema.parse({
      ...variant,
      allergens: [],
      allergenLabels: { labels: [], incomplete: false },
      mayContain: ["AW", "AM"],
      allergensPrecautionary: true,
    });

    expect(parsed.mayContain).toEqual(["AW", "AM"]);
    expect(parsed.allergensPrecautionary).toBe(true);
  });

  it("refuse un code de trace vide", () => {
    expect(syncVariantSchema.safeParse({ ...variant, mayContain: [""] }).success).toBe(false);
  });
});

/**
 * Les libellés par langue (plan « la boutique affiche les allergènes »,
 * 2026-10-27) — ajoutés sans changer de version, comme les traces.
 */
describe("les libellés d’allergènes par langue", () => {
  it("lit un envoi d’avant le champ comme « on ne sait pas »", () => {
    expect(syncVariantSchema.parse(variant).allergenTexts).toBeNull();
  });

  it("transporte les libellés des allergènes et des traces, langue par langue", () => {
    const allergenTexts = {
      fr: { contains: ["Gluten"], mayContain: ["Fruits à coque"] },
      en: { contains: ["Gluten"], mayContain: ["Nuts"] },
      it: { contains: ["Glutine"], mayContain: ["Frutta a guscio"] },
    };

    expect(syncVariantSchema.parse({ ...variant, allergenTexts }).allergenTexts).toEqual(
      allergenTexts,
    );
  });

  it("refuse un libellé vide", () => {
    expect(
      syncVariantSchema.safeParse({
        ...variant,
        allergenTexts: { fr: { contains: [""], mayContain: [] } },
      }).success,
    ).toBe(false);
  });
});
