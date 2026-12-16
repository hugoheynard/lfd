import { Body, Controller, Delete, Get, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";
import {
  createProductPayloadSchema,
  productEditorialPayloadSchema,
  updateProductIdentityPayloadSchema,
  updateVariantPricingPayloadSchema,
  type CreateProductPayload,
  type ProductDetailView,
  type ProductEditorialPayload,
  type ProductReadinessView,
  type ProductListView,
  type ProductListScreenView,
  type UpdateProductIdentityPayload,
  type UpdateVariantPricingPayload,
  setProductMediaPayloadSchema,
  setProductOperationOnlyPayloadSchema,
  setProductColdRequirementPayloadSchema,
  setProductVatPayloadSchema,
  setProductAudiencePayloadSchema,
  type SetProductAudiencePayload,
  addProductVariantPayloadSchema,
  alignVariantPayloadSchema,
  type SetProductMediaPayload,
  type SetProductOperationOnlyPayload,
  type SetProductColdRequirementPayload,
  type SetProductVatPayload,
  type AddProductVariantPayload,
  renameProductVariantPayloadSchema,
  type RenameProductVariantPayload,
  setVariantShopNamePayloadSchema,
  type SetVariantShopNamePayload,
  type AlignVariantPayload,
  saveVariantAllergensPayloadSchema,
  saveVariantNutritionPayloadSchema,
  type SaveVariantAllergensPayload,
  type SaveVariantNutritionPayload,
} from "@lfd/pim-contracts";

import type { ProductComplianceWarningView } from "@lfd/pim-contracts";
import { ListProductComplianceWarningsQuery } from "../regulatory/list-product-compliance-warnings.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AddProductVariantCommand } from "../variants/add-product-variant.js";
import { RenameProductVariantCommand } from "../variants/rename-product-variant.js";
import { SetVariantShopNameCommand } from "../variants/set-variant-shop-name.js";
import { AlignVariantOnDefaultCommand } from "../variants/align-variant-on-default.js";
import { ArchiveProductCommand } from "../lifecycle/archive-product.js";
import { CreateProductCommand } from "../lifecycle/create-product.js";
import { DeclareProductReadyCommand } from "../readiness/declare-product-ready.js";
import { WithdrawProductReadinessCommand } from "../readiness/withdraw-product-readiness.js";
import { SaveVariantAllergensCommand } from "../regulatory/save-variant-allergens.js";
import { SaveVariantNutritionCommand } from "../regulatory/save-variant-nutrition.js";
import { GetProductDetailQuery } from "../lifecycle/get-product-detail.js";
import { GetProductReadinessQuery } from "../readiness/get-product-readiness.js";
import { ListProductsQuery } from "../lifecycle/list-products.js";
import { ActivateProductCommand } from "../lifecycle/activate-product.js";
import { RestoreProductCommand } from "../lifecycle/restore-product.js";
import { DeactivateProductCommand } from "../lifecycle/deactivate-product.js";
import { SetProductMediaCommand } from "../media/set-product-media.js";
import { SetProductOperationOnlyCommand } from "../sale/set-product-operation-only.js";
import { SetProductColdRequirementCommand } from "../sale/set-product-cold-requirement.js";
import { SetProductVatCommand } from "../sale/set-product-vat.js";
import { SetProductAudienceCommand } from "../sale/set-product-audience.js";
import { UpdateProductEditorialCommand } from "../media/update-product-editorial.js";
import { UpdateProductIdentityCommand } from "../lifecycle/update-product-identity.js";
import { UpdateVariantPricingCommand } from "../sale/update-variant-pricing.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { idFilter } from "../../../../platform/shared/http/query-filters.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

const complianceFilters = z.strictObject({ productId: idFilter.optional() });

/**
 * Produits du catalogue — dispatchés sur les bus CQRS. L'édition se fait **par
 * section** (une requête par section, pas par champ).
 *
 * Surface staff murée par `@AdminSurface("pim_catalog")` : identité vérifiée
 * contre l'annuaire, puis périmètre. Elle a été **ouverte** tant que le
 * référentiel vivait dans son propre processus — un jeton Auth0 valide
 * suffisait, et un révoqué gardait la main sur le catalogue.
 */
@AdminSurface("pim_catalog")
@Controller("catalogue/products")
export class ProductController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** La liste nue — l'assistant et tout lecteur qui n'a pas de copie à garder. */
  @Get()
  @AgentRead("Toutes les fiches produit du référentiel, en liste")
  async listProducts(): Promise<ProductListView[]> {
    const listing = await this.listing();
    return [...listing.items];
  }

  /**
   * La liste et le numéro `pim` lu avant elle : l'écran du référentiel le
   * retient pour ignorer l'écho de son propre geste. Déclarée AVANT `:id`,
   * qui l'avalerait sinon.
   */
  @Get("screen")
  @AgentRead("Les fiches produit et leur numéro de version, pour l'écran du référentiel")
  listProductsScreen(): Promise<ProductListScreenView> {
    return this.listing();
  }

  private listing(): Promise<ProductListScreenView> {
    return this.queries.execute<ListProductsQuery, ProductListScreenView>(new ListProductsQuery());
  }

  /**
   * Les fiches non archivées qui portent au moins un constat du jugement
   * unique (bloquant ou avertissement). Déclarée AVANT `:id`, qui l'avalerait
   * sinon. Une absence ne vaut pas conformité. `?productId=` : les constats de
   * cette seule fiche (la fiche, après une publication) ; la table des
   * produits, elle, les lit dans sa propre réponse.
   */
  @Get("compliance-warnings")
  @AgentRead("Les fiches produit qui ont un défaut de conformité, bloquant ou en avertissement")
  complianceWarnings(
    @Query(new ZodQuery(complianceFilters)) filters: z.infer<typeof complianceFilters>,
  ): Promise<ProductComplianceWarningView[]> {
    return this.queries.execute<ListProductComplianceWarningsQuery, ProductComplianceWarningView[]>(
      new ListProductComplianceWarningsQuery(filters.productId ?? null),
    );
  }

  /** Détail complet d'un produit : le socle + sa couche éditoriale (pour l'édition). */
  @Get(":id")
  @AgentRead("Une fiche produit complète : identité, déclinaisons, textes et visuels")
  getProduct(@Param("id") id: string): Promise<ProductDetailView | null> {
    return this.queries.execute<GetProductDetailQuery, ProductDetailView | null>(
      new GetProductDetailQuery(id),
    );
  }

  @Post()
  async createProduct(
    @Body(new ZodBody(createProductPayloadSchema)) body: CreateProductPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ) {
    const id = await this.commands.execute<CreateProductCommand, string>(
      new CreateProductCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  /** Section Identité : nom + nature + famille en une opération. */
  @Put(":id/identity")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async updateIdentity(
    @Param("id") id: string,
    @Body(new ZodBody(updateProductIdentityPayloadSchema))
    body: UpdateProductIdentityPayload,
  ) {
    await this.commands.execute<UpdateProductIdentityCommand, void>(
      new UpdateProductIdentityCommand(id, body),
    );
    return { id };
  }

  /** Section Description (couche éditoriale). */
  @Put(":id/editorial")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async editProductEditorial(
    @Param("id") id: string,
    @Body(new ZodBody(productEditorialPayloadSchema))
    body: ProductEditorialPayload,
  ) {
    await this.commands.execute<UpdateProductEditorialCommand, void>(
      new UpdateProductEditorialCommand(id, body),
    );
    return { id };
  }

  /**
   * Section **Visuels** : la liste entière, dans son ordre.
   *
   * Un `PUT` de remplacement, comme les autres sections — l'écran envoie ce
   * qu'il affiche. Ce panneau n'avait AUCUNE route : on pouvait attacher des
   * images à la création et plus jamais y toucher.
   */
  @Put(":id/media")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setProductMedia(
    @Param("id") id: string,
    @Body(new ZodBody(setProductMediaPayloadSchema)) body: SetProductMediaPayload,
  ) {
    await this.commands.execute<SetProductMediaCommand, void>(
      new SetProductMediaCommand(id, body.media),
    );
    return { id };
  }

  /**
   * **Vendu seulement pendant une opération** — la case de la fiche (D3 du plan
   * des opérations datées). L'état entier, comme les autres sections.
   */
  @Put(":id/operation-only")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setProductOperationOnly(
    @Param("id") id: string,
    @Body(new ZodBody(setProductOperationOnlyPayloadSchema))
    body: SetProductOperationOnlyPayload,
  ) {
    await this.commands.execute<SetProductOperationOnlyCommand, void>(
      new SetProductOperationOnlyCommand(id, body.operationOnly),
    );
    return { id };
  }

  /**
   * **Demande le froid** — la case de la fiche (lot 4 bis du plan de
   * préparation de tournée). L'état entier, comme les autres sections.
   */
  @Put(":id/cold-requirement")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setProductColdRequirement(
    @Param("id") id: string,
    @Body(new ZodBody(setProductColdRequirementPayloadSchema))
    body: SetProductColdRequirementPayload,
  ) {
    await this.commands.execute<SetProductColdRequirementCommand, void>(
      new SetProductColdRequirementCommand(id, body.requiresCold),
    );
    return { id };
  }

  /** À qui la fiche vend — `null` la rend à sa famille. */
  @Put(":id/audience")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setProductAudience(
    @Param("id") id: string,
    @Body(new ZodBody(setProductAudiencePayloadSchema)) body: SetProductAudiencePayload,
  ) {
    await this.commands.execute<SetProductAudienceCommand, void>(
      new SetProductAudienceCommand(id, body.audience),
    );
    return { id };
  }

  /**
   * Section **Tarif & TVA** : la dérogation de la fiche au taux de sa famille.
   *
   * Un `PUT` de remplacement comme les autres sections — l'écran envoie ce qu'il
   * affiche, carte vide comprise, et la carte vide est le retour à l'héritage.
   */
  /**
   * Ajoute une **déclinaison** à la fiche.
   *
   * Un `POST` sous la fiche, et non une ressource `/variants` à la racine : une
   * déclinaison n'existe pas seule, son rang et sa référence se dérivent de son
   * produit, et l'agrégat qui la reçoit est le produit.
   */
  @Post(":id/variants")
  async addVariant(
    @Param("id") id: string,
    @Body(new ZodBody(addProductVariantPayloadSchema)) body: AddProductVariantPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ) {
    const variantId = await this.commands.execute<AddProductVariantCommand, string>(
      new AddProductVariantCommand(id, body, staffUserId, intentKey),
    );
    return { id: variantId };
  }

  /**
   * **Rebaptise une déclinaison** — son libellé interne, l'onglet du
   * référentiel (`plan-identite-de-declinaison.md`, I5). Le chemin garde
   * `/name` : c'est le geste du crayon, et son appelant est le même.
   *
   * Un `PUT` sur `/name` et non un `PATCH` de la déclinaison entière : le nom
   * est la SEULE chose qu'on puisse y changer après coup. La référence est
   * immuable et les options décrivent l'article — un verbe qui les accepterait
   * toutes les trois inviterait à recycler un SKU, ce que la porte
   * `lint:sku-never-recycled` interdit par ailleurs.
   */
  @Put(":id/variants/:variantId/name")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async renameVariant(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(renameProductVariantPayloadSchema)) body: RenameProductVariantPayload,
  ) {
    await this.commands.execute<RenameProductVariantCommand, void>(
      new RenameProductVariantCommand(id, variantId, body.label),
    );
    return { id, variantId };
  }

  /**
   * **Le nom de boutique d'une déclinaison** et ses langues — la carte
   * « Identité de la déclinaison », enregistrée seule (§ 3 du même plan).
   */
  @Put(":id/variants/:variantId/shop-name")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setVariantShopName(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(setVariantShopNamePayloadSchema)) body: SetVariantShopNamePayload,
  ) {
    await this.commands.execute<SetVariantShopNameCommand, void>(
      new SetVariantShopNameCommand(id, variantId, body.name),
    );
    return { id, variantId };
  }

  /**
   * Aligne une déclinaison sur le défaut pour UNE section, ou l'en détache.
   *
   * Un `PUT` : l'écran envoie l'état de sa case, pas une bascule. Deux clics
   * rapides sur une bascule laisseraient l'écran et la base en désaccord sans
   * que rien ne le dise.
   *
   * La section voyage dans le corps et non dans le chemin : c'est le même
   * geste sur le même objet, et une route par section aurait multiplié les
   * chemins à murer au fur et à mesure que la liste s'allonge.
   */
  @Put(":id/variants/:variantId/alignment")
  @Idempotent(
    "pose l'alignement : rejoué, l'état est déjà celui demandé et le handler sort sans écrire ni journaliser",
  )
  async alignVariant(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(alignVariantPayloadSchema)) body: AlignVariantPayload,
  ) {
    await this.commands.execute<AlignVariantOnDefaultCommand, void>(
      new AlignVariantOnDefaultCommand(id, variantId, body.aspect, body.aligned),
    );
    return { id: variantId };
  }

  @Put(":id/vat")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setProductVat(
    @Param("id") id: string,
    @Body(new ZodBody(setProductVatPayloadSchema)) body: SetProductVatPayload,
  ) {
    await this.commands.execute<SetProductVatCommand, void>(
      new SetProductVatCommand(id, body.vatByContext),
    );
    return { id };
  }

  /** Section Tarif & logistique : prix + poids de la déclinaison en une opération. */
  @Put(":id/variants/:variantId/pricing")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setVariantPricing(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(updateVariantPricingPayloadSchema))
    body: UpdateVariantPricingPayload,
  ) {
    await this.commands.execute<UpdateVariantPricingCommand, void>(
      new UpdateVariantPricingCommand(id, variantId, body),
    );
    return { id, variantId };
  }

  /**
   * Section **Allergènes** : ce que la déclinaison contient, et ses traces.
   *
   * Séparée de la nutrition depuis le 2026-09-22 : une seule requête remplaçait
   * les deux moitiés, donc celui qui écrivait l'une devait renvoyer l'autre — et
   * l'oublier l'effaçait, sur de la donnée d'étiquette.
   */
  @Put(":id/variants/:variantId/allergens")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async saveVariantAllergens(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(saveVariantAllergensPayloadSchema))
    body: SaveVariantAllergensPayload,
  ) {
    await this.commands.execute<SaveVariantAllergensCommand, void>(
      new SaveVariantAllergensCommand(id, variantId, body),
    );
    return { id, variantId };
  }

  /**
   * Section **Nutrition** : les valeurs pour 100 g.
   *
   * ⚠️ **Refuse (400) un corps qui porte `allergens` ou `mayContain`.** Cette
   * adresse recevait la fiche entière ; les accepter sans les écrire rendrait un
   * `200` sur une déclaration de sécurité que personne n'a enregistrée, ce qui
   * est pire qu'un refus (§7 du plan). Le message nomme la route de sortie.
   */
  @Put(":id/variants/:variantId/nutrition")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la fiche telle quelle, et le journal se tait quand rien n'a changé",
  )
  async saveVariantNutrition(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(saveVariantNutritionPayloadSchema))
    body: SaveVariantNutritionPayload,
  ) {
    await this.commands.execute<SaveVariantNutritionCommand, void>(
      new SaveVariantNutritionCommand(id, variantId, body),
    );
    return { id, variantId };
  }

  /**
   * **Déclarer la fiche publiable** — une signature, pas une mise en vente.
   *
   * Sans corps : il n'y a rien à paramétrer. Ce qui est affirmé, c'est l'état
   * de la fiche à cet instant, et l'instant comme l'auteur sont pris au vol
   * (horloge de la requête, acteur du contexte) plutôt que fournis par
   * l'appelant — un client qui pourrait dater ou signer à la place de
   * quelqu'un d'autre viderait la déclaration de son sens.
   *
   * Refusée (409) sur un produit archivé, ou hors requête identifiée.
   */
  @Put(":id/ready")
  @Idempotent(
    "pose la signature : rejouée par le même signataire sans contenu modifié depuis, ni nouvelle date, ni fait, ni réémission",
  )
  async declareProductReady(@Param("id") id: string): Promise<ProductReadinessView | null> {
    await this.commands.execute<DeclareProductReadyCommand, void>(
      new DeclareProductReadyCommand(id),
    );
    // Commande puis requête, et non une commande qui rendrait un modèle de
    // lecture : l'écran a besoin de la date et de l'auteur pour repeindre sa
    // vignette, et les relire coûte moins que de recharger la fiche entière —
    // ce qui écraserait la saisie en cours.
    return this.queries.execute<GetProductReadinessQuery, ProductReadinessView | null>(
      new GetProductReadinessQuery(id),
    );
  }

  /**
   * Activation — la route garde son nom `/publish` jusqu'au lot 3 du plan
   * `plan-catalogue-synchronise-par-audience.md`. Refusée (409) si une
   * déclinaison active n'a pas d'allergènes, si aucune n'a de prix, s'il manque
   * un taux pour une clientèle de l'audience, ou si le produit est archivé —
   * c'est l'agrégat qui tranche.
   */
  /**
   * **Retirer la signature** — l'inverse de `PUT :id/ready`, même droit
   * (décision de Hugo, 2026-10-26). Rend `null` : la fiche n'a plus de
   * déclaration, et l'écran repeint sa vignette sans relire la fiche.
   *
   * Refusée (409) sur une fiche non signée ou archivée.
   */
  @Delete(":id/ready")
  @Idempotent(
    "le retrait est refusé sur une fiche qui n'est pas déclarée prête (409) : rejoué, rien ne s'écrit",
  )
  async withdrawProductReadiness(@Param("id") id: string): Promise<null> {
    await this.commands.execute<WithdrawProductReadinessCommand, void>(
      new WithdrawProductReadinessCommand(id),
    );
    return null;
  }

  @Put(":id/publish")
  @Idempotent(
    "une fiche déjà en vente rend « rien à faire » : rejouée, le handler sort sans écrire ni journaliser",
  )
  async activateProduct(@Param("id") id: string) {
    await this.commands.execute<ActivateProductCommand, void>(new ActivateProductCommand(id));
    return { id };
  }

  /** Désactivation (route `/unpublish`) : la fiche redevient inactive, pas archivée. */
  @Put(":id/unpublish")
  @Idempotent(
    "une fiche déjà en brouillon rend « rien à faire » : rejouée, le handler sort sans écrire ni journaliser",
  )
  async deactivateProduct(@Param("id") id: string) {
    await this.commands.execute<DeactivateProductCommand, void>(new DeactivateProductCommand(id));
    return { id };
  }

  @Put(":id/archive")
  @Idempotent(
    "une fiche déjà archivée rend « rien à faire » : rejouée, le handler sort sans écrire ni journaliser",
  )
  async archiveProduct(@Param("id") id: string) {
    await this.commands.execute<ArchiveProductCommand, void>(new ArchiveProductCommand(id));
    return { id };
  }

  @Put(":id/restore")
  @Idempotent(
    "l'agrégat refuse de restaurer une fiche qui n'est pas archivée (409) : rejouée, rien ne s'écrit",
  )
  async restoreProduct(@Param("id") id: string) {
    await this.commands.execute<RestoreProductCommand, void>(new RestoreProductCommand(id));
    return { id };
  }
}
