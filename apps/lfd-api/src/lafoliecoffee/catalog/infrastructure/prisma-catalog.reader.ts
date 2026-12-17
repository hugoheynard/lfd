import { Injectable } from "@nestjs/common";
import type { OrderLineAllergens } from "@lfd/contracts";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { timeCatalogueRead } from "./catalogue-read-timing.js";
import {
  CatalogReader,
  type ResolvedCatalogItem,
  type ShopAudience,
} from "../domain/ports/catalog.reader.js";
import { saleUnitOf } from "./catalog-sale-unit.js";
import { shopAllergenFactsOf } from "./shop-allergen-facts.js";
import { PUBLIC_SALES_CONTEXT } from "../domain/public-context.js";
import { soldAudienceOf } from "../domain/served-to.js";
import { viewerAudience, type CatalogViewer } from "../domain/catalog-viewer.js";
import {
  ACCESS_DECISION_COLUMNS,
  accessOf,
  reservationInclude,
  type AccessRow,
  type ItemAccess,
} from "./catalog-item-access.js";
import { publicByContextOf } from "./public-by-context.js";
import { STILL_SOLD } from "./sellable-filter.js";
import { translationsColumnOf } from "./catalog-translations-column.js";
import {
  FLAT_LINEAGE,
  lineageFrom,
  type FamilyLineage,
  type Lineage,
} from "./catalog-family-lineage.js";
import { servedImageAlt } from "./catalog-image-alt.js";
import { shopItemName, shopSkuOf } from "../domain/shop-sku.js";
import { soldUnderShopSkus } from "./shop-sku-filter.js";
import type { CatalogTranslations } from "../domain/catalog-translations.js";
import type { CatalogFamily } from "../domain/catalog-family.js";

/**
 * La forme que Prisma rend, article + famille + décision locale + réservation.
 * Exportée pour l'instantané (`catalogue-snapshot/`), dont les vues passent
 * leurs lignes à {@link servedItem} : le filtrage ne change pas de code,
 * seulement de source (plan des matériaux du catalogue, § 2.1).
 */
export interface ItemRow extends AccessRow {
  readonly sku: string;
  readonly productSku: string;
  readonly name: string;
  readonly priceMillicents: number | null;
  readonly publicByContext: unknown;
  readonly isDefault: boolean;
  /** Le nom de la fiche (`NULL` avant le fil v16). */
  readonly productName: string | null;
  readonly position: number;
  readonly vatRatePercent: { toNumber: () => number } | null;
  readonly allergens: unknown;
  readonly allergenLabels: unknown;
  readonly allergensPrecautionary: boolean;
  readonly allergenTexts: unknown;
  readonly note: string | null;
  readonly nameTranslations: unknown;
  readonly noteTranslations: unknown;
  readonly description: string | null;
  readonly descriptionTranslations: unknown;
  readonly imageUrl: string | null;
  readonly thumbnailUrl: string | null;
  readonly thumbnailAlt: string | null;
  readonly thumbnailWidth: number | null;
  readonly thumbnailHeight: number | null;
  readonly imageAlt: string | null;
  readonly imageWidth: number | null;
  readonly imageHeight: number | null;
  readonly imageFocalX: number | null;
  readonly imageFocalY: number | null;
  readonly thumbnailFocalX: number | null;
  readonly thumbnailFocalY: number | null;
  readonly orderLimitDaysBefore: number | null;
  readonly orderLimitTime: string | null;
  readonly orderLimitGraceMinutes: number | null;
  readonly orderLimitStaffMayExceed: boolean;
  /** À qui l'article se vend — `NULL` lu `both` (cf. `servedTo`). */
  readonly audience: string | null;
  /** À valider pour la boutique publique (lot 3) — cf. `servedTo`. */
  readonly publicReviewPending: boolean;
  /** À valider pour les pros (Hugo, 2026-10-15) — cf. `servedTo`. */
  readonly proReviewPending: boolean;
  /** L'unité de vente (`TEXT` contraint) et, au poids, le pas et le minimum en grammes. */
  readonly saleUnit: string;
  readonly weightMinGrams: number | null;
  readonly weightStepGrams: number | null;
  /** La quantité minimale publiée, par clientèle (fil v15) ; `NULL` = aucune. */
  readonly proMinQuantity: number | null;
  readonly publicMinQuantity: number | null;
  /** Le multiple de commande publié, par clientèle (fil v20) ; `NULL` = aucun. */
  readonly proOrderMultiple: number | null;
  readonly publicOrderMultiple: number | null;
  // Le taux de la FAMILLE n'y figure plus : plus rien ici ne le lit. Le laisser
  // dans la forme suffirait à ce qu'un jour quelqu'un le relise « puisqu'il est
  // là ».
  readonly category: {
    readonly id: string;
    readonly name: string;
    readonly nameTranslations: unknown;
    readonly slug: string;
    readonly parentId: string | null;
    readonly position: number;
  };
  readonly override: {
    readonly isHidden: boolean;
    readonly isHiddenPublic: boolean;
    readonly isFeaturedPro: boolean;
    readonly isFeaturedPublic: boolean;
    readonly reservedVisibility: string;
    readonly orderAccess: string | null;
  } | null;
}

/**
 * Compose le reçu et le décidé — **une seule fois, ici**.
 *
 * Laisser cette composition fuir vers les appelants donnerait autant de versions
 * de « quel prix s'applique » qu'il y a d'écrans, et la première divergence
 * serait un client qui voit un prix que le checkout refuse.
 */
@Injectable()
export class PrismaCatalogReader extends CatalogReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** Une seule ligne visée par index, jamais le catalogue entier chargé puis filtré. */
  async findByShopSku(shopSku: string, viewer: CatalogViewer): Promise<ResolvedCatalogItem | null> {
    const row = await timeCatalogueRead(() =>
      this.prisma.catalogItem.findFirst({
        where: { ...soldUnderShopSkus([shopSku]), ...STILL_SOLD },
        include: itemInclude(viewer),
      }),
    );
    if (row === null) {
      return null;
    }
    const lineage = await this.lineage([row]);
    return servedItem(row, viewer, lineage);
  }

  async listByShopSkus(
    shopSkus: readonly string[],
    viewer: CatalogViewer,
  ): Promise<ReadonlyMap<string, ResolvedCatalogItem>> {
    if (shopSkus.length === 0) {
      return new Map();
    }
    const rows = await timeCatalogueRead(() =>
      this.prisma.catalogItem.findMany({
        where: { ...soldUnderShopSkus(shopSkus), ...STILL_SOLD },
        include: itemInclude(viewer),
      }),
    );
    const resolved = new Map<string, ResolvedCatalogItem>();
    const lineage = await this.lineage(rows);
    for (const row of rows) {
      const item = servedItem(row, viewer, lineage);
      if (item !== null) {
        resolved.set(shopSkuOf(row), item);
      }
    }
    return resolved;
  }

  async listSellable(viewer: CatalogViewer): Promise<ResolvedCatalogItem[]> {
    const rows = await timeCatalogueRead(() =>
      this.prisma.catalogItem.findMany({
        where: {
          ...STILL_SOLD,
          // Deux conditions indépendantes, donc un `AND` explicite : deux clés
          // `OR` dans le même objet se seraient écrasées en silence.
          AND: [
            // Le masquage et l'audience se jugent APRÈS la lecture, par `servedTo`
            // — la règle unique que les autres lectures appellent aussi. Les
            // écrire ici en SQL en ferait une seconde copie.
            // Le mur : sans taux de TVA, on ne sait pas facturer. L'article reste
            // au catalogue et se voit dans le paramétrage ; il ne se vend pas.
            //
            // 🔴 Le taux de l'ARTICLE, et lui seul. Cette clause acceptait aussi
            // celui de la famille — cf. `billableRate`.
            { vatRatePercent: { not: null } },
          ],
        },
        include: itemInclude(viewer),
        // 🔴 `sku` DÉPARTAGE, et ce n'est pas de la coquetterie : le référentiel
        // envoie `position: 0` sur **tous** les articles (vérifié le 2026-09-10 —
        // dix-neuf viennoiseries, dix-neuf zéros). Les deux premiers critères sont
        // donc à égalité sur tout un rayon, et Postgres rend alors l'ordre qu'il
        // veut : celui du tas, qui change dès qu'une ligne est réécrite. Poser un
        // prix faisait SAUTER l'article qu'on venait d'éditer.
        //
        // Le départage tient que `position` finisse garni ou non : un tri à
        // égalités n'est pas un tri.
        orderBy: [{ category: { position: "asc" } }, { position: "asc" }, { sku: "asc" }],
      }),
    );
    const lineage = await this.lineage(rows);
    return rows.flatMap((row) => {
      const item = servedItem(row, viewer, lineage);
      return item === null ? [] : [item];
    });
  }

  /**
   * **La lignée des familles** des lignes lues.
   *
   * Une famille sans parente est sa propre lignée : c'est le cas de toutes au
   * 2026-09-26, et ce chemin ne coûte alors AUCUNE lecture de plus — le budget
   * du devis (`test/pricing-budget.e2e-spec.ts`) compte les allers-retours au
   * schéma, et la hiérarchie ne doit pas le payer tant qu'elle n'existe pas.
   *
   * Dès qu'une famille lue a une parente, le miroir est lu entier, en une
   * requête : il ne porte pas de relation vers le parent, seulement
   * `parent_id`, la profondeur n'est pas bornée, et la table tient en quelques
   * lignes. La descente est celle de l'heure limite (`categoryPathOf`) — une
   * seconde implémentation finirait par diverger.
   */
  private async lineage(rows: readonly ItemRow[]): Promise<Lineage> {
    if (rows.every((row) => row.category.parentId === null)) {
      return FLAT_LINEAGE;
    }
    const families = await timeCatalogueRead(() =>
      this.prisma.catalogCategory.findMany({
        select: { id: true, parentId: true, name: true, position: true, nameTranslations: true },
      }),
    );
    return lineageFrom(families);
  }
}

/** Ce que chaque lecture demande : la famille, la décision locale, la réservation. */
export function itemInclude(viewer: CatalogViewer) {
  return {
    category: true as const,
    override: { select: ACCESS_DECISION_COLUMNS },
    ...reservationInclude(viewer),
  };
}

/**
 * **L'article tel que ce lecteur le reçoit**, ou `null`.
 *
 * 🔴 Les quatre lectures passent par ici, et c'est le point : elles lisaient
 * le masquage chacune à sa façon jusqu'au 2026-09-21 (relevé par `vitruve`),
 * et rendre le seul rayon conscient de la réservation aurait fait diverger le
 * rayon et la caisse. `accessOf` applique `servedToViewer` — audience,
 * masquages, validations, S3, réservation (`plan-articles-sur-mesure.md`,
 * § 5) ; `locked` n'arrive que chez le lecteur qui l'a demandé (S7).
 */
export function servedItem(
  row: ItemRow,
  viewer: CatalogViewer,
  lineage: Lineage,
): ResolvedCatalogItem | null {
  const access = accessOf(row, viewer, lineage(row.category.id).path);
  if (access.verdict === "absent") {
    return null;
  }
  const audience = viewerAudience(viewer);
  const served = servedPriceOf(row, audience);
  return served === null ? null : resolve(row, served, lineage, audience, access);
}

/** L'entrée du pipeline de prix, et le taux qui l'accompagne. */
interface ServedPrice {
  readonly unitPriceMillicents: number;
  readonly pimPriceMillicents: number;
  readonly vatRate: number;
}

/**
 * **Ce qu'on sert à qui regarde** — l'unique endroit où l'audience change le
 * prix, et c'est tout ce qu'elle change.
 *
 * Au `pro` : le prix pro HT du référentiel. Au `public` : **l'étiquette** du
 * référentiel, mise hors taxe au taux de son contexte — et surtout **pas le
 * prix PRO**, qui n'est pas le sien.
 *
 * 🔴 **Plus aucun prix décidé ici** (lot D de
 * `plan-catalogue-synchronise-par-audience.md`, 2026-10-15). La plateforme
 * remplaçait le prix pro (`price_millicents`) et l'étiquette publique
 * (`decided_public_ttc_cents`) ; le référentiel porte depuis le lot P un prix
 * pro saisi qui prime, et un remplacement local masquait en silence ses
 * corrections. Mercuriales, promotions et paliers s'appliquent par-dessus,
 * comme avant : ils partent de `unitPriceMillicents`.
 *
 * `pimPriceMillicents` reste égal au prix servi : la vitrine ne barre un prix
 * que lorsque la RÉSOLUTION le baisse, jamais sur une étiquette.
 *
 * 🔴 **`null` = pas vendable à cette audience, et on n'invente rien.** Un
 * article sans taux ne se facture pas ; un article dont le référentiel n'a pas
 * encore poussé le prix public ne se vend pas au public ; un article sans prix
 * pro (`price_millicents` `NULL`, 2026-10-27,
 * `saisir-un-prix.md`) ne se vend pas aux pros — même chemin
 * qu'un taux absent.
 */
function servedPriceOf(row: ItemRow, audience: ShopAudience): ServedPrice | null {
  const pimPriceMillicents = row.priceMillicents;
  if (audience === "pro") {
    const vatRate = billableRate(row);
    return vatRate === null || pimPriceMillicents === null
      ? null
      : { unitPriceMillicents: pimPriceMillicents, pimPriceMillicents, vatRate };
  }
  const price = publicByContextOf(row.publicByContext)?.[PUBLIC_SALES_CONTEXT];
  if (price === undefined) {
    return null;
  }
  return {
    unitPriceMillicents: price.htMillicents,
    pimPriceMillicents: price.htMillicents,
    vatRate: price.vatRatePercent,
  };
}

/**
 * **Le taux qu'on facturera pour cet article**, ou `null` s'il n'y en a pas.
 *
 * L'article, et lui seul.
 *
 * 🔴 **Le repli sur la famille a été retiré le 2026-09-06**, et sa propre note
 * annonçait ce retrait : « à retirer une fois que tous les articles ont reçu
 * leur taux (un push suffit) ». Le push existe depuis le 2026-08-31 et le seed
 * le rejoue.
 *
 * L'héritage n'est pas perdu pour autant, et c'est le point : **il a lieu dans
 * le PIM**, à la projection (`effectiveVat(famille, produit)`), une fois par
 * push, tracé, et corrigeable à l'écran. Ce repli-ci en était un SECOND, joué à
 * chaque facturation, contre la copie miroir de la famille, sans trace et sans
 * qu'aucun écran ne puisse le dire. Deux héritages pour une question, dont un
 * muet.
 *
 * Ce qu'il facturait vraiment : un article dont la ligne du miroir date d'avant
 * que le taux descende sur les articles. La projection l'écarte aujourd'hui
 * (`variant_sans_taux`) — mais un article écarté n'est pas RETIRÉ du miroir, sa
 * ligne d'avant reste en vente. C'est ce chemin-là qui est refermé.
 */
function billableRate(row: ItemRow): number | null {
  return row.vatRatePercent?.toNumber() ?? null;
}

/**
 * La règle de résolution, en une ligne : **la décision locale gagne quand elle
 * existe**, sinon c'est le prix du PIM. Le taux est passé **déjà vérifié non
 * nul** : un article sans TVA n'arrive jamais ici, il a été écarté avant.
 *
 * Les deux sont rendus. Un écran qui ne verrait que le prix final ne pourrait
 * pas dire « prix PIM 2,40 € · prix B2B 2,10 € », et un prix sans provenance ne
 * se défend pas devant un client qui le conteste.
 */
function featuredFor(row: ItemRow, viewer: ShopAudience): boolean {
  return (viewer === "pro" ? row.override?.isFeaturedPro : row.override?.isFeaturedPublic) ?? false;
}

/** Le chemin, et les parentes seulement s'il y en a : une famille racine n'en porte pas. */
function familyLineageOf({
  path,
  ancestors,
}: FamilyLineage): Pick<CatalogFamily, "path" | "ancestors"> {
  return ancestors.length === 0 ? { path } : { path, ancestors };
}

function resolve(
  row: ItemRow,
  served: ServedPrice,
  lineage: Lineage,
  viewer: ShopAudience,
  access: ItemAccess,
): ResolvedCatalogItem {
  return {
    sku: row.sku,
    productSku: row.productSku,
    // « fiche — déclinaison » hors défaut (V5) — le nom que la vitrine, le
    // devis et la ligne de commande portent tous trois.
    name: shopItemName(row.name),
    productName: row.productName,
    unitPriceMillicents: served.unitPriceMillicents,
    pimPriceMillicents: served.pimPriceMillicents,
    vatRate: served.vatRate,
    categoryId: row.category.id,
    categoryName: row.category.name,
    // `NULL` lu `both`, comme `servedTo` le lit : une ligne jamais reçue par un fait.
    audience: soldAudienceOf(row.sku, row.audience),
    reservation: access.mark,
    menu: access.menu,
    ...(access.staffOnly === true ? { staffOnly: true as const } : {}),
    translations: {
      name: nameTranslationsOf(row),
      note: translationsColumnOf(row.noteTranslations),
      description: translationsColumnOf(row.descriptionTranslations),
      categoryName: translationsColumnOf(row.category.nameTranslations),
    },
    family: {
      id: row.category.id,
      name: row.category.name,
      position: row.category.position,
      slug: row.category.slug,
      ...familyLineageOf(lineage(row.category.id)),
    },
    isDefault: row.isDefault,
    // Lue par la commande (P3) : l'unité dans laquelle la quantité se compte,
    // et ce contre quoi une quantité au poids se valide.
    saleUnit: saleUnitOf(row.sku, row.saleUnit),
    weightMinGrams: row.weightMinGrams,
    weightStepGrams: row.weightStepGrams,
    minQuantities: { pro: row.proMinQuantity, public: row.publicMinQuantity },
    orderMultiples: { pro: row.proOrderMultiple, public: row.publicOrderMultiple },
    // Mis en avant POUR CE LECTEUR (2026-10-18) : la tuile d'un pro ne dit
    // « Incontournable » que de ce qu'on a mis en avant chez les pros.
    isFeatured: featuredFor(row, viewer),
    allergens: frozenAllergens(row),
    shopAllergens: shopAllergenFactsOf(row),
    orderTimeLimit: orderTimeLimitOf(row),
    note: row.note,
    description: row.description,
    image: imageOf(row),
    thumbnail: thumbnailOf(row),
  };
}

/**
 * Les traductions du nom servi : celles de la déclinaison, précédées du nom
 * de la fiche hors défaut. Le fait ne porte pas les traductions de la fiche :
 * elle reste en français (`plan-declinaisons-en-vignette.md`, V5).
 */
function nameTranslationsOf(row: ItemRow): CatalogTranslations {
  const translations = translationsColumnOf(row.nameTranslations);
  return Object.fromEntries(
    Object.entries(translations).map(([language, name]) => [language, shopItemName(name)]),
  );
}

/**
 * Le packshot, ou `null`.
 *
 * L'URL commande : sans elle il n'y a rien à afficher, et les trois autres
 * colonnes ne décrivent plus rien. Les dimensions, elles, restent légitimement
 * nulles — « pas mesuré » est un état, pas un trou.
 */
function imageOf(row: ItemRow): ResolvedCatalogItem["image"] {
  if (row.imageUrl === null) {
    return null;
  }
  return {
    url: row.imageUrl,
    alt: servedImageAlt(row.imageAlt),
    width: row.imageWidth,
    height: row.imageHeight,
    focal: focalOf(row.imageFocalX, row.imageFocalY),
  };
}

/**
 * La vignette de rayon, ou `null`.
 *
 * Même mécanique et même raison que le packshot — l'URL commande. `null` est
 * le cas COURANT tant qu'un push v10 n'a pas tourné : la vignette ne
 * traversait pas avant, et la vitrine retombe alors sur le packshot, ce
 * qu'elle a toujours fait.
 */
function thumbnailOf(row: ItemRow): ResolvedCatalogItem["thumbnail"] {
  if (row.thumbnailUrl === null) {
    return null;
  }
  return {
    url: row.thumbnailUrl,
    alt: servedImageAlt(row.thumbnailAlt),
    width: row.thumbnailWidth,
    height: row.thumbnailHeight,
    focal: focalOf(row.thumbnailFocalX, row.thumbnailFocalY),
  };
}

/**
 * Les colonnes de limite ↔ un objet, ou `null`.
 *
 * **Tout ou rien** : il suffit qu'une des trois manque pour qu'il n'y ait pas de
 * limite. Une limite sans heure ne se compare à rien, et recoller un objet
 * partiel donnerait au checkout une règle qu'il croirait pouvoir appliquer.
 */
function orderTimeLimitOf(row: ItemRow): ResolvedCatalogItem["orderTimeLimit"] {
  const { orderLimitDaysBefore, orderLimitTime, orderLimitGraceMinutes } = row;
  if (orderLimitDaysBefore === null || orderLimitTime === null || orderLimitGraceMinutes === null) {
    return null;
  }
  return {
    daysBefore: orderLimitDaysBefore,
    time: orderLimitTime,
    graceMinutes: orderLimitGraceMinutes,
    staffMayExceed: row.orderLimitStaffMayExceed,
  };
}

/**
 * Les allergènes tels qu'ils seront **figés sur la ligne de commande**.
 *
 * ⚠️ Rien n'est fabriqué ici. Un article sans déclaration rend `null`, et
 * jamais `{ codes: [] }` : la seconde forme affirmerait « aucun allergène » sur
 * une fiche qui n'en porte pas encore, et cette affirmation-là finirait figée
 * dans une commande — donc irrattrapable. Une liste servie par précaution
 * part avec `incomplete` levé, pour la même raison.
 */
function frozenAllergens(row: ItemRow): OrderLineAllergens | null {
  const codes = Array.isArray(row.allergens)
    ? row.allergens.filter((code): code is string => typeof code === "string")
    : null;
  const labelsRaw =
    typeof row.allergenLabels === "object" && row.allergenLabels !== null
      ? (row.allergenLabels as { labels?: unknown; incomplete?: unknown })
      : null;
  const labels = Array.isArray(labelsRaw?.labels)
    ? labelsRaw.labels.flatMap((entry) =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as { category?: unknown }).category === "string" &&
        typeof (entry as { label?: unknown }).label === "string"
          ? [
              {
                category: (entry as { category: string }).category,
                label: (entry as { label: string }).label,
              },
            ]
          : [],
      )
    : null;

  // Ni codes ni mentions : l'article est antérieur au fil qui les transporte.
  // C'est une ABSENCE, et elle se propage telle quelle.
  if (codes === null && labels === null) {
    return null;
  }
  // Servie par précaution (règle B), la liste ne porte que la composition et
  // peut être vide : figée sans l'aveu, elle se lirait « aucun allergène »
  // dans une commande — donc irrattrapable.
  return {
    codes,
    labels,
    incomplete: labelsRaw?.incomplete === true || row.allergensPrecautionary,
  };
}

/**
 * **Les SKU en vente réservés aux opérations datées** (D3) — la moitié
 * « articles » de `CatalogOperationsReader`.
 *
 * Ici plutôt que dans l'adaptateur des opérations, et c'est la porte qui le
 * veut : `lint:withdrawn-filter` n'admet la lecture de `catalogItem` que dans
 * les lecteurs qui portent le filtre du retrait. Un article retiré n'est pas en
 * vente — qu'il soit exclusif ou non ne dit plus rien.
 */
export async function operationOnlySkusOf(prisma: PrismaService): Promise<ReadonlySet<string>> {
  const rows = await timeCatalogueRead(() =>
    prisma.catalogItem.findMany({
      where: { ...STILL_SOLD, operationOnly: true },
      select: { sku: true },
    }),
  );
  return new Set(rows.map((row) => row.sku));
}

/** Les deux colonnes du point focal, ou `null` : une moitié de point ne désigne rien. */
function focalOf(x: number | null, y: number | null): { x: number; y: number } | null {
  return x === null || y === null ? null : { x, y };
}
