import {
  syncMediaSchema,
  syncMinQuantitiesSchema,
  syncOrderMultiplesSchema,
  syncOptionGroupSchema,
  syncProductSchema,
  syncSaleUnitSchema,
  syncVariantSchema,
} from "@lfd/catalog-sync";
import { catalogueAudienceSchema } from "@lfd/pim-contracts";
import { z } from "zod";

import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import {
  CatalogFactPayloadError,
  catalogFamilyFactSchema,
} from "./catalog-category-changed.fact.js";
import type { CatalogProductFactBody } from "./catalog-facts.js";
import { catalogTranslationsSchema } from "./translations.js";

/** Nom STABLE du fait, clé de routage vers `@DurableHandler`. */
export const PIM_CATALOG_PRODUCT_CHANGED = "pim.catalog_product_changed";

/**
 * La forme du fait, reprise du fil du push (`syncProductSchema`,
 * `syncVariantSchema`) : un article émis et un article poussé se valident par
 * les mêmes règles — c'est la « validation par article reprise » de 2a4.
 *
 * Deux écarts, voulus : les déclinaisons peuvent être ZÉRO (une fiche inactive,
 * ou dont aucune déclinaison n'est complète, s'émet quand même), et la fiche
 * porte son statut, son audience, ses manques et sa famille.
 */
const payloadSchema = z.object({
  productId: z.string().min(1),
  seq: z.number().int().positive(),
  emittedAt: z.string().datetime({ offset: true }),
  status: z.enum(["inactive", "active", "archived"]),
  audience: catalogueAudienceSchema,
  // Lot 3 : absent d'un fait émis avant lui, lu `null` — « on ne sait pas ».
  audienceInherited: z.boolean().nullable().default(null),
  // Lot des langues (2026-10-18) : les traductions sont absentes d'un fait
  // émis avant lui, et lues `null` — le récepteur sert alors le français.
  product: syncProductSchema.omit({ variants: true }).extend({
    noteTranslations: catalogTranslationsSchema,
    // La description longue (décision de Hugo, 2026-11-25) : absente d'un
    // fait émis avant elle, et lue `null` — rien n'avait voyagé, la fiche
    // la reçoit à sa prochaine émission.
    description: z.string().nullable().default(null),
    descriptionTranslations: catalogTranslationsSchema,
    // Le sur mesure de la FICHE, porté par la v17 seule : relu, plus émis
    // (v18 : il est sur chaque déclinaison). Absent, il est lu ABSENT — pas
    // `false` : le commerce laisse alors sa colonne intacte.
    customRecipe: z.boolean().optional(),
    // L7 de `les-declinaisons.md` (fait seul, sans version
    // d'instantané) : absente d'un fait émis avant elle, et lue `null`. Une
    // fiche détachée avant ce lot la reçoit à sa prochaine émission.
    detachedFromSku: z.string().min(1).nullable().default(null),
  }),
  // Les prix au kilo (fil v13, `saisir-un-prix.md`) sont absents d'un
  // fait émis avant eux, et lus `null` — « non saisi », ce qui était vrai.
  variants: z.array(
    syncVariantSchema.extend({
      nameTranslations: catalogTranslationsSchema,
      proPricePerKgMillicents: z.number().int().positive().nullable().default(null),
      publicPricePerKgTtcCents: z.number().int().positive().nullable().default(null),
      // L'unité de vente (fil v14, `vente-au-poids.md`) : absente d'un
      // fait émis avant elle, et lue « à la pièce, sans pas ni minimum » —
      // ce qu'était tout article.
      saleUnit: syncSaleUnitSchema.default("piece"),
      weightMinGrams: z.number().int().positive().nullable().default(null),
      weightStepGrams: z.number().int().positive().nullable().default(null),
      // La quantité minimale (fil v15, `la-quantite-minimale.md`) : absente
      // d'un fait émis avant elle, et lue `null` : aucun minimum n'existait,
      // et le commerce la range sans minimum.
      minQuantities: syncMinQuantitiesSchema.nullable().default(null),
      // Le multiple de commande (fil v20, `plan-multiple-de-commande.md`) :
      // absent d'un fait émis avant lui, et lu `null` — le commerce le range
      // sans multiple.
      orderMultiples: syncOrderMultiplesSchema.nullable().default(null),
      // La trace de la déclinaison d'origine (`les-declinaisons.md`,
      // fait seul, sans version d'instantané) : absente d'un fait émis avant
      // elle, et lue `null` — la règle du défaut s'applique alors au commerce.
      detachedFromVariantSku: z.string().min(1).nullable().default(null),
      // Le sur mesure de la déclinaison (fil v18,
      // `le-sur-mesure.md`, V3) : absent d'un fait émis
      // avant lui, et lu ABSENT — le commerce retombe sur l'en-tête v17.
      customRecipe: z.boolean().optional(),
      // Les groupes d'options actifs (fil v19, `plan-options-de-commande.md`,
      // § 3.2) : absents d'un fait émis avant eux, et lus comme une liste
      // vide — aucune option n'existait.
      optionGroups: z.array(syncOptionGroupSchema).default([]),
      // Les photos de la déclinaison (fait seul, sans version d'instantané) :
      // absentes, elles sont lues ABSENTES — l'article montre celles de
      // l'en-tête. `null` dit autre chose : aucune photo.
      image: syncMediaSchema.nullable().optional(),
      thumbnail: syncMediaSchema.nullable().optional(),
    }),
  ),
  gaps: z.record(z.string(), z.array(z.string().min(1))),
  family: catalogFamilyFactSchema,
});

/**
 * **Une fiche du référentiel a changé** — fait DURABLE que le référentiel
 * DÉCLARE dans son canal vers la plateforme (lot 2a de
 * `documentation/catalogue/plan-catalogue-synchronise-par-audience.md`, C3, C4).
 *
 * Il porte l'**instantané complet** de la fiche, relu en base sous verrou par
 * `CatalogEmitter` en fin de transaction — pas un diff : il se rejoue seul, et
 * le plus récent gagne (`seq`).
 *
 * ## Ce qu'il n'est pas
 *
 * ⚠️ **Il ne se journalise pas.** Le référentiel trace déjà la DÉCISION
 * (`product.*`) ; ceci en est la conséquence.
 *
 * ⚠️ **Il ne porte pas les règles globales** (limites de commande, rapport
 * pro) : elles voyagent comme règles (C3, lot 4). Un réglage global
 * réémettrait sinon tout le catalogue.
 *
 * ## Pourquoi il vit dans le CANAL
 *
 * Un fait qu'un autre bloc consomme fait partie de la surface publiée, au même
 * titre qu'un port (`lint:context-boundaries`) : `pim → b2b` reste interdit, la
 * plateforme écoute un fait du canal.
 *
 * Clé `pim.catalog_product_changed:<productId>:<seq>`.
 */
export class CatalogProductChangedFact implements DurableEvent {
  constructor(
    readonly productId: string,
    readonly seq: number,
    /** L'instant d'émission, au `Clock` du référentiel — la date de réception côté plateforme. */
    readonly emittedAt: string,
    readonly body: CatalogProductFactBody,
  ) {}

  durableFact(): DurableFact {
    return {
      type: PIM_CATALOG_PRODUCT_CHANGED,
      key: `${PIM_CATALOG_PRODUCT_CHANGED}:${this.productId}:${String(this.seq)}`,
      payload: {
        productId: this.productId,
        seq: this.seq,
        emittedAt: this.emittedAt,
        ...this.body,
      },
    };
  }

  /** @throws {CatalogFactPayloadError} payload hors forme — faute d'émetteur. */
  static fromPayload(payload: Readonly<Record<string, unknown>>): CatalogProductChangedFact {
    const parsed = payloadSchema.safeParse(payload);
    if (!parsed.success) {
      throw new CatalogFactPayloadError(PIM_CATALOG_PRODUCT_CHANGED, parsed.error.message);
    }
    const { productId, seq, emittedAt, ...body } = parsed.data;
    return new CatalogProductChangedFact(productId, seq, emittedAt, body);
  }
}
