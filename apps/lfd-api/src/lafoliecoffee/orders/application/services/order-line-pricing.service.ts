import { Injectable } from "@nestjs/common";
import { saleUnitOfLine, type OrderLineInput as OrderLineRequest } from "@lfd/contracts";

import type { PricingParties } from "../../../pricing/domain/loaded-pricer.js";
import type { PromotionBuyerKind } from "../../../promotions/domain/promotion-targeting.js";
import { promotionBuyerKindOf } from "../../domain/value-objects/order-promotion-buyer-kind.js";

/** La société servie, seule clé que le catalogue lit. */
type ServedCompany = Pick<PricingParties, "companyId">;

/**
 * La société servie et la porte d'entrée (lot L10 du plan des promotions) :
 * ce que la tarification d'un panier reçoit — la porte vient de la route ou
 * de la commande, jamais d'un corps de requête.
 */
type ServedBuyer = Pick<PricingParties, "companyId" | "buyerKind"> & {
  /**
   * Le public des promotions quand il n'est pas la porte (cf. `OrderParties`) :
   * c'est lui que les publics « invités » et « inscrits » lisent.
   */
  readonly promotionBuyerKind?: PromotionBuyerKind;
  /** L'équipe saisit : pas de minimum d'achat en pièces (cf. `OrderParties`). */
  readonly minimumsWaived?: boolean;
  /** L'équipe saisit : les articles « Équipe seulement » s'ouvrent (cf. `OrderParties`). */
  readonly staffEntry?: boolean;
  /**
   * Le payeur et le jour de la commande, pour le tarif convenu (QD8) — posés
   * par la passation et par la révision, qui connaissent le payeur. Absent
   * pour un devis : il chiffre, la passation refuse.
   */
  readonly negotiated?: NegotiatedPayer;
};
import { Pricer } from "../../../pricing/application/pricer.js";
import { UnknownSkuError } from "../../../catalog/domain/errors/unknown-sku.error.js";
import {
  type CatalogItem,
  ProductCatalogReader,
} from "../../../catalog/domain/ports/product-catalog.reader.js";
import { minQuantityFor } from "../../../catalog/domain/catalog-min-quantities.js";
import { orderMultipleFor } from "../../../catalog/domain/catalog-order-multiples.js";
import { CatalogViewers } from "../../../catalog/application/catalog-viewers.service.js";
import {
  pricingCompanyOf,
  viewerAudience,
  type CatalogViewer,
} from "../../../catalog/domain/catalog-viewer.js";
import { refuseUnorderable } from "../../../catalog/domain/errors/reserved-article-refused.error.js";
import type { OfferedOptionGroup } from "../../../catalog/domain/option-groups/catalog-option-groups.js";
import type { ShopAudience } from "../../../catalog/domain/ports/catalog.reader.js";
import { OfferedOptionGroupsReader } from "../../../catalog/domain/ports/offered-option-groups.reader.js";
import {
  freezeOptionChoices,
  mergeRequestedOptions,
} from "../../domain/services/line-option-choices.js";
import type { RequestedOptionChoice } from "../../domain/value-objects/order-line-options.js";
import { OutsideNegotiatedScopeError } from "../../domain/errors/outside-negotiated-scope.error.js";
import { NegotiatedScope, type NegotiatedPayer } from "../../domain/ports/negotiated-scope.js";
import {
  ensureMinimumQuantity,
  ensureOrderMultiple,
  ensureSaleQuantity,
} from "../../domain/services/sale-quantity-rules.js";
import {
  priceLine,
  type LineToPrice,
  type ResolvedOrderLine,
} from "../../domain/services/price-line.js";
import { DatedPublicPriceUnsupportedError } from "../../domain/errors/dated-public-price.error.js";
import { splitStaleUnitLines, type StaleUnitLine } from "../../domain/services/stale-unit-lines.js";
import type { PricingCaller } from "../../../pricing/application/pricing-caller.js";

export type { ResolvedOrderLine };

/** « Maintenant » : la porte du prix lit l'horloge, une fois. */
const NOW = Symbol("now");

/** La passation d'une commande d'origine, et la quantité sur laquelle chaque palier se juge. */
interface AsPlaced {
  readonly at: Date;
  readonly tierQuantities: ReadonlyMap<string, number>;
}

/**
 * **Le prix des lignes d'un panier**, et rien d'autre.
 *
 * Extrait d'`OrderDrafting`, qui composait à la fois le prix ET l'acheminement
 * — deux raisons de changer dans un même fichier. Ici vivent le catalogue et la
 * mise en forme d'une ligne ; là-bas restent les points de retrait, les zones et
 * les défauts de livraison.
 *
 * ## 🔴 Ce service ne décide plus rien
 *
 * La recette qui fabrique un prix vivait ici, dans quatre-vingt-dix lignes
 * `async`. Elle est passée dans le **tarificateur** (`LoadedPricer`), qui est
 * désormais le seul appelant de `resolvePrice` du dépôt, et le chargement dans
 * `PricingMaterialsLoader`, qui est la seule séquence de lecture. Ce qui reste
 * est le travail d'un orchestrateur, en trois temps :
 *
 * 1. **résoudre le catalogue en un lot** — c'est lui l'autorité de prix, jamais
 *    le client ;
 * 2. **demander le tarificateur** pour ce lot, ce client, cet instant ;
 * 3. **façonner** chaque ligne.
 *
 * Le compte de lectures ne dépend pas de la taille du panier.
 */
@Injectable()
export class OrderLinePricing {
  constructor(
    private readonly catalog: ProductCatalogReader,
    private readonly pricer: Pricer,
    private readonly viewers: CatalogViewers,
    private readonly negotiatedScope: NegotiatedScope,
    private readonly offeredOptions: OfferedOptionGroupsReader,
  ) {}

  /**
   * Fusionne les lignes par SKU (quantités additionnées) puis résout chacune —
   * c'est ici que le prix devient autoritaire, jamais celui du client.
   *
   * La fusion précède tout, et c'est ce qui rend le palier de volume juste :
   * deux lignes de 60 croissants ouvrent le palier « 100+ », alors qu'aucune ne
   * l'ouvrirait seule.
   *
   * ⚠️ **`PricingParties` et non `OrderParties`** : ce service ne lit que le
   * `companyId`. Le port s'est resserré pour que le devis PUBLIC de la boutique
   * puisse l'appeler — il n'a pas de saisisseur à nommer, et lui en inventer un
   * aurait mis une fausse identité sur le chemin qui tarife.
   *
   * Seule la société servie : le compte de tarif (un principal suivi) est
   * résolu par la porte du prix, à l'instant de la résolution.
   *
   * @throws {UnknownSkuError} un SKU que le catalogue ne connaît pas.
   * @throws {ReservedArticleRefusedError} un article réservé à un autre compte.
   * @throws {ArticleOffMenuError} un article hors de la carte du site (`carte-des-sites.md`, § 3.7).
   * @throws {OutsideNegotiatedScopeError} un article hors du tarif convenu d'un payeur sur devis de période.
   * @throws {QuantityBelowMinimumError} un SKU sous le minimum de la clientèle.
   * @throws {QuantityOffMultipleError} un SKU hors du multiple de commande de la clientèle.
   * @throws {CompanyClosedOrderRefusedError} la société servie est terminée.
   */
  async resolve(
    input: readonly OrderLineRequest[],
    parties: ServedBuyer,
    caller: PricingCaller,
  ): Promise<ResolvedOrderLine[]> {
    const viewer = await this.billingViewer(parties);
    return this.priceAll(input, { withTiers: false, caller, viewer, parties }, NOW);
  }

  /**
   * **Le prix tel qu'il était à la passation d'une commande** — la SEULE
   * entrée datée de ce service, et le seul chemin qui écrit avec un prix daté
   * (`le-pointage-et-les-rattrapages.md`) : le complément constaté après
   * coup, tarifé comme si sa commande d'origine avait été bien saisie.
   * `placedAt` est l'instant de passation de l'origine (`orders.created_at`) ;
   * la porte relit les décisions rangées à cette date et rescelle le tarif
   * d'entrée sur l'historique canonique.
   *
   * `tierQuantities` : par SKU, la quantité sur laquelle le palier se juge —
   * celle du bon remis de l'origine plus celle du complément. La ligne garde
   * sa quantité demandée ; seul le prix unitaire suit le palier de la quantité
   * totale. Un SKU absent se juge sur sa propre quantité.
   *
   * L'appelant le déclare `adjustment` à la sonde.
   *
   * @throws {DatedPublicPriceUnsupportedError} un client servi au prix public.
   * @throws {NoCanonicalPriceAtError} un article sans trace de prix à cette date.
   * @throws les refus de {@link resolve}.
   */
  async resolveAsPlacedOn(
    input: readonly OrderLineRequest[],
    parties: ServedBuyer,
    placedAt: Date,
    tierQuantities: ReadonlyMap<string, number>,
  ): Promise<ResolvedOrderLine[]> {
    const viewer = await this.billingViewer(parties);
    return this.priceAll(
      input,
      { withTiers: false, caller: "adjustment", viewer, parties },
      { at: placedAt, tierQuantities },
    );
  }

  /**
   * **Le même prix, plus ce qui l'explique** — pour un devis, jamais pour une
   * commande.
   *
   * La seule différence est la grille du barème, qui coûte une résolution
   * complète par palier. La facturer à chaque commande ferait payer à toutes les
   * ventes un tableau que seul le devis affiche — et lui donnerait un mode de
   * défaillance qu'une vente n'a pas à connaître.
   */
  async explain(
    input: readonly OrderLineRequest[],
    parties: ServedBuyer,
    caller: PricingCaller,
  ): Promise<ResolvedOrderLine[]> {
    const viewer = await this.billingViewer(parties);
    return this.priceAll(input, { withTiers: true, caller, viewer, parties }, NOW);
  }

  /**
   * **Le minimum en pièces de chaque SKU, pour la clientèle servie** — une
   * lecture du catalogue par lot, sans tarifer. Sert les lignes GARDÉES d'une
   * révision dont la quantité change (dérogation à R3, Hugo, 2026-10-29) :
   * leur prix reste figé, seul le minimum se relit.
   *
   * Même déduction d'audience que {@link priceAll}, pour que la ligne gardée
   * soit tenue au minimum même qu'une ligne nouvelle. Un SKU sorti du
   * catalogue est ABSENT de la table rendue, jamais présent à `null`.
   *
   * 🔴 **Réservation levée, ici seulement** (`le-sur-mesure.md`,
   * § 5, Q4) : ces SKU sont déjà commandés par cette commande. Sans la levée,
   * un article dont la réservation a changé tomberait absent, et son minimum
   * serait sauté en silence (`ensureKeptMinimums`). Les lignes NOUVELLES
   * passent `priceAll`, donc le mur.
   */
  async minimumsOf(
    skus: readonly string[],
    parties: ServedCompany,
  ): Promise<ReadonlyMap<string, number | null>> {
    if (skus.length === 0) {
      return new Map();
    }
    const viewer = await this.viewers.forKeptLines(parties.companyId);
    const audience = viewerAudience(viewer);
    const catalogue = await this.catalog.resolveMany(skus, viewer);
    return new Map(
      [...catalogue].map(([sku, item]) => [sku, minQuantityFor(item.minQuantities, audience)]),
    );
  }

  /**
   * **Le multiple de commande de chaque SKU, pour la clientèle servie** — le
   * jumeau de {@link minimumsOf}, même lecteur, même levée de la réservation,
   * même absence pour un SKU sorti du catalogue. Sert les lignes GARDÉES
   * d'une révision dont la quantité change (`plan-multiple-de-commande.md`, Q7).
   */
  async orderMultiplesOf(
    skus: readonly string[],
    parties: ServedCompany,
  ): Promise<ReadonlyMap<string, number | null>> {
    if (skus.length === 0) {
      return new Map();
    }
    const viewer = await this.viewers.forKeptLines(parties.companyId);
    const audience = viewerAudience(viewer);
    const catalogue = await this.catalog.resolveMany(skus, viewer);
    return new Map(
      [...catalogue].map(([sku, item]) => [sku, orderMultipleFor(item.orderMultiples, audience)]),
    );
  }

  /**
   * **Les groupes d'options proposés aux lignes GARDÉES d'une révision** qui
   * redisent leurs options (`plan-options-de-commande.md`, § 3.3) — à la
   * clientèle du client de la commande, même lecteur que {@link minimumsOf}.
   * Une lecture, rien si aucun SKU.
   */
  async keptOptionGroups(
    skus: readonly string[],
    parties: ServedCompany,
  ): Promise<ReadonlyMap<string, readonly OfferedOptionGroup[]>> {
    if (skus.length === 0) {
      return new Map();
    }
    const viewer = await this.viewers.forKeptLines(parties.companyId);
    return this.offeredOptions.offeredFor(skus, viewerAudience(viewer));
  }

  /**
   * **Le prix du moment des lignes GARDÉES d'une révision dont la quantité
   * change** (`documentation/promotions/plan-remises-acquises.md`, § 10.1) —
   * pour le comparer au figé, jamais pour le substituer en silence.
   *
   * Même lecteur que {@link minimumsOf} (réservation levée : ces SKU sont déjà
   * commandés par cette commande), même tarification que la passation, à
   * l'instant de la requête. Un SKU sorti du catalogue est rendu à `null` —
   * il ne se retarife plus, et c'est à l'appelant de le refuser par son nom,
   * jamais à la résolution de lever une erreur brute.
   */
  async repriceKept(
    lines: readonly OrderLineRequest[],
    parties: ServedBuyer,
  ): Promise<ReadonlyMap<string, ResolvedOrderLine["line"] | null>> {
    if (lines.length === 0) {
      return new Map();
    }
    const viewer = await this.viewers.forKeptLines(parties.companyId);
    const catalogue = await this.catalog.resolveMany(
      [...new Set(lines.map((line) => line.sku))],
      viewer,
    );
    const present = lines.filter((line) => catalogue.has(line.sku));
    const priced = await this.priceAll(
      present,
      { withTiers: false, caller: "checkout", viewer, parties },
      NOW,
      catalogue,
    );
    const bySku = new Map(priced.map((entry) => [entry.line.sku, entry.line]));
    return new Map(lines.map((line) => [line.sku, bySku.get(line.sku) ?? null]));
  }

  /**
   * **Le panier sans ses lignes d'une unité périmée, puis son prix** — pour
   * le devis de la boutique (`saisir-un-prix.md`, § 3).
   *
   * UNE lecture du catalogue pour les deux : le tri des lignes périmées et la
   * tarification des lignes gardées lisent la même résolution. Les faire
   * séparément coûtait une lecture de plus à chaque devis
   * (`test/pricing-budget.e2e-spec.ts`, régression du 2026-10-29).
   */
  async resolveWithoutStaleUnits(
    input: readonly OrderLineRequest[],
    parties: ServedBuyer,
    caller: PricingCaller,
  ): Promise<{
    readonly resolved: ResolvedOrderLine[];
    readonly kept: readonly OrderLineRequest[];
    readonly removed: readonly StaleUnitLine[];
  }> {
    if (input.length === 0) {
      return { resolved: [], kept: input, removed: [] };
    }
    const viewer = await this.billingViewer(parties);
    const catalogue = await this.catalog.resolveMany(
      [...new Set(input.map((line) => line.sku))],
      viewer,
    );
    const split = splitStaleUnitLines(
      input.map((line) => ({ line, sku: line.sku, saleUnit: saleUnitOfLine(line) })),
      catalogue,
    );
    const kept = split.kept.map(({ line }) => line);
    const resolved = await this.priceAll(
      kept,
      { withTiers: false, caller, viewer, parties },
      NOW,
      catalogue,
    );
    return { resolved, kept, removed: split.removed };
  }

  private billingViewer(parties: ServedBuyer): Promise<CatalogViewer> {
    // Verrouillés compris — pour les refuser par leur nom (S2), jamais pour
    // les tarifer : `refuseUnorderable` passe avant toute ligne.
    // Et la société terminée y est refusée par son nom (P0) : devis et
    // passation, client comme saisie staff, passent tous ici.
    return this.viewers.forBilling(
      parties.companyId,
      "served_and_locked",
      parties.staffEntry === true,
    );
  }

  private async priceAll(
    input: readonly OrderLineRequest[],
    {
      withTiers,
      caller,
      viewer,
      parties,
    }: {
      readonly withTiers: boolean;
      readonly caller: PricingCaller;
      readonly viewer: CatalogViewer;
      readonly parties: ServedBuyer;
    },
    /**
     * L'instant de résolution : {@link NOW}, ou la passation d'une commande
     * d'origine.
     *
     * Le checkout ne passe jamais d'instant : un prix qui facture se résout à
     * l'horloge de la requête, et laisser un appelant choisir son instant sur ce
     * chemin-là ouvrirait la porte à une commande passée « hier ». La seule
     * entrée datée est {@link resolveAsPlacedOn}, celle du complément constaté
     * après coup — nommée, et appelée par lui seul.
     */
    asPlaced: AsPlaced | typeof NOW,
    /** Le catalogue déjà lu par l'appelant pour CES lignes, s'il l'a lu. */
    loaded?: ReadonlyMap<string, CatalogItem>,
  ): Promise<ResolvedOrderLine[]> {
    const quantities = new Map<string, number>();
    for (const line of input) {
      quantities.set(line.sku, (quantities.get(line.sku) ?? 0) + line.quantity);
    }
    const requestedAt = asPlaced === NOW ? undefined : asPlaced.at;
    const tierOf = (sku: string, quantity: number): number =>
      asPlaced === NOW ? quantity : (asPlaced.tierQuantities.get(sku) ?? quantity);

    // 🔴 **Ce service ne lit PAS l'horloge** (correctif du 2026-10-30). Il
    // résolvait `at = this.clock.now()` puis le passait à la porte, qui relisait
    // l'horloge pour juger l'époque. Dans une requête, l'instant est gelé et les
    // deux lectures coïncident ; HORS requête (job, consommateur, semis, e2e qui
    // appelle un handler), `SystemClock` rend le mur à chaque appel, la seconde
    // lecture tombait une milliseconde plus tard, et `epochOf` jugeait la
    // question du présent comme une relecture — rescellée à l'historique
    // canonique, qui ne porte que le prix PRO. Un invité payait le prix pro.
    //
    // « Maintenant » se dit donc par l'ABSENCE d'instant : la porte du prix est
    // le seul lecteur de l'horloge sur ce chemin, et elle la lit une fois.
    // Seul le complément constaté après coup (`resolveAsPlacedOn`) renseigne
    // `requestedAt` : la passation de sa commande d'origine.
    const audience = viewerAudience(viewer);
    if (requestedAt !== undefined && audience === "public") {
      // L'historique canonique ne connaît que le tarif pro : relu au public, il
      // rendrait un prix plausible et faux. Refusé plutôt que deviné.
      throw new DatedPublicPriceUnsupportedError(requestedAt);
    }

    // Le catalogue est résolu EN UN LOT, avant tout le reste : depuis qu'il vient
    // de la base, le résoudre ligne à ligne ferait une requête par ligne de
    // panier sur le chemin qui facture.
    //
    // 🔴 **L'audience décide de l'entrée**, et c'est la même déduction qu'au
    // rayon : « sans société » veut dire « sans rien de négocié », donc le prix
    // d'étiquette. La faire ici ET au rayon n'est pas une duplication, c'est
    // l'exigence que les deux s'accordent — `quote-order-parity` le tient, et
    // un e2e du rayon vérifie qu'il annonce ce que le devis chiffre.
    //
    // Et le LECTEUR porte la société (`le-sur-mesure.md`, § 6) : un
    // article réservé à un autre compte est refusé par son nom, un `hidden`
    // reste inconnu.
    const catalogue = loaded ?? (await this.catalog.resolveMany([...quantities.keys()], viewer));
    refuseUnorderable(catalogue, quantities.keys());
    // Le tarif convenu (QD8) : un payeur sur devis de période ne commande que
    // ce que sa mercuriale cite. L'équipe qui saisit n'y échappe pas.
    await this.refuseOutsideScope(catalogue, quantities.keys(), parties.negotiated);
    // 🔴 Le SKU inconnu est refusé AVANT le chargement des matériaux. Charger
    // d'abord ferait payer des lectures pour un panier qu'on va refuser.
    //
    // Et chaque ligne DEMANDÉE se valide contre son article avant la fusion :
    // son unité, et au poids son pas, son minimum, sa garde
    // (`vente-au-poids.md`, P3). Refusée, jamais corrigée.
    for (const line of input) {
      ensureSaleQuantity(foundOrRefused(catalogue, line.sku), {
        quantity: line.quantity,
        saleUnit: saleUnitOfLine(line),
      });
    }
    // Puis le TOTAL de chaque SKU contre le minimum de SA clientèle
    // (`la-quantite-minimale.md`, Q5) — la même audience que le prix, donc
    // le même minimum que le rayon a annoncé. Devis et passation passent ici.
    // L'équipe n'y est pas tenue (décidé par Hugo le 2026-11-23).
    for (const [sku, quantity] of parties.minimumsWaived === true ? [] : quantities) {
      const found = foundOrRefused(catalogue, sku);
      ensureMinimumQuantity(
        { ...found, minQuantity: minQuantityFor(found.minQuantities, audience) },
        quantity,
      );
    }
    // Et contre le multiple de commande de SA clientèle
    // (`plan-multiple-de-commande.md`, Q4, Q5). L'équipe y est tenue : une
    // plaque ne se coupe pas, quel que soit celui qui saisit.
    for (const [sku, quantity] of quantities) {
      const found = foundOrRefused(catalogue, sku);
      ensureOrderMultiple(
        { ...found, orderMultiple: orderMultipleFor(found.orderMultiples, audience) },
        quantity,
      );
    }
    // Les options demandées (`plan-options-de-commande.md`, § 3.3), fusionnées
    // par SKU comme les quantités, puis jugées contre ce que le catalogue
    // propose à la clientèle du CLIENT — l'audience du lecteur, celle du
    // client même quand l'équipe saisit. Un panier sans option ne lit rien.
    const requestedOptions = mergeRequestedOptions(
      input.map((line) => ({
        sku: line.sku,
        quantity: line.quantity,
        saleUnit: saleUnitOfLine(line),
        optionChoices: line.optionChoices,
      })),
    );
    const offered = await this.offeredOptionsFor(requestedOptions, audience);
    const lines = [...quantities].map(([sku, quantity]) => {
      const found = foundOrRefused(catalogue, sku);
      const item: LineToPrice = {
        sku: found.sku,
        name: found.name,
        unitPriceMillicents: found.unitPriceMillicents,
        vatRate: found.vatRate,
        allergens: found.allergens,
        // L'article SCELLÉ, tel que le catalogue l'a frappé : c'est lui que le
        // tarificateur exige, et c'est ce qui interdit de lui présenter un prix
        // qu'on aurait recopié d'ailleurs.
        article: found.article,
      };
      return { item, quantity };
    });

    if (lines.length === 0) {
      // Un panier vide n'a rien à charger. La porte le refuse, et c'est à
      // l'appelant qui peut en avoir un de le dire — pas au chargeur de rendre
      // un tarificateur muet.
      return [];
    }

    const lot = await this.pricer.load({
      articles: lines.map(({ item, quantity }) => ({
        article: item.article,
        quantity: tierOf(item.sku, quantity),
      })),
      buyer: {
        kind: "real",
        // La société du LECTEUR, jamais l'identifiant brut : servie au public
        // (P0), elle ne charge ni mercuriale ni tarif de canal (§ 11, B2).
        companyId: pricingCompanyOf(viewer),
        // La porte d'entrée de la route (L10) : un public « inscrits » ne
        // baisse le prix que derrière une route qui a résolu un `Principal`.
        // Le public figé ou établi à la saisie d'une fiche l'emporte (B2).
        buyerKind: promotionBuyerKindOf(parties),
      },
      at: requestedAt,
      caller,
    });

    return lines.map(({ item, quantity }) => {
      const resolved = priceLine(
        { item, quantity, tierQuantity: tierOf(item.sku, quantity), withTiers },
        lot,
      );
      const requested = requestedOptions.get(item.sku);
      return requested === undefined
        ? resolved
        : {
            ...resolved,
            line: {
              ...resolved.line,
              optionChoices: freezeOptionChoices(
                { ...resolved.line, productName: item.name },
                requested,
                offered.get(item.sku) ?? [],
              ),
            },
          };
    });
  }

  /** Les groupes proposés aux SKU qui demandent une option — aucune lecture sinon. */
  private async offeredOptionsFor(
    requested: ReadonlyMap<string, readonly RequestedOptionChoice[]>,
    audience: ShopAudience,
  ): Promise<ReadonlyMap<string, readonly OfferedOptionGroup[]>> {
    return requested.size === 0
      ? new Map()
      : this.offeredOptions.offeredFor([...requested.keys()], audience);
  }

  /**
   * Refuse le premier article que le tarif convenu du payeur ne cite pas,
   * dans l'ordre demandé. Sans payeur, ou hors devis de période, rien n'est
   * lu de plus que la question.
   *
   * @throws {UnknownSkuError} un SKU que le catalogue ne connaît pas.
   * @throws {OutsideNegotiatedScopeError} un article hors du tarif convenu.
   */
  private async refuseOutsideScope(
    catalogue: ReadonlyMap<string, CatalogItem>,
    skus: Iterable<string>,
    negotiated: NegotiatedPayer | undefined,
  ): Promise<void> {
    if (negotiated === undefined || negotiated.payerCompanyId === null) {
      return;
    }
    const scope = await this.negotiatedScope.scopeFor(negotiated.payerCompanyId, negotiated.day);
    if (scope === null) {
      return;
    }
    for (const sku of skus) {
      const found = foundOrRefused(catalogue, sku);
      if (!scope.has(sku)) {
        throw new OutsideNegotiatedScopeError(sku, found.name);
      }
    }
  }
}

/** @throws {UnknownSkuError} un SKU que le catalogue ne connaît pas. */
function foundOrRefused(catalogue: ReadonlyMap<string, CatalogItem>, sku: string): CatalogItem {
  const found = catalogue.get(sku);
  if (found === undefined) {
    throw new UnknownSkuError(sku);
  }
  return found;
}
