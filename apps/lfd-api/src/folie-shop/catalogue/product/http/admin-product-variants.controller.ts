import { Body, Controller, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { PriceChangeView } from "../domain/ports/variant-price-history.reader.js";
import { SetVariantBarcodeCommand } from "../details/set-variant-barcode.js";
import { SetVariantPackageCommand } from "../details/set-variant-package.js";
import { SetVariantPackagesCommand } from "../details/set-variant-packages.js";
import { SetVariantSupplierReferenceCommand } from "../details/set-variant-supplier-reference.js";
import { GetVariantPriceHistoryQuery } from "../pricing-history/get-variant-price-history.js";
import { AddVariantCommand } from "../variants/add-variant.js";
import { ChangeVariantPriceCommand } from "../variants/change-variant-price.js";
import { ChangeVariantPricesCommand } from "../variants/change-variant-prices.js";
import { DeleteVariantCommand } from "../variants/delete-variant.js";
import { DiscontinueVariantCommand } from "../variants/discontinue-variant.js";
import { GenerateVariantsCommand } from "../variants/generate-variants.js";
import { ReactivateVariantCommand } from "../variants/reactivate-variant.js";
import { SetDefaultVariantCommand } from "../variants/set-default-variant.js";
import {
  addVariantSchema,
  changeVariantPriceSchema,
  changeVariantPricesSchema,
  generateVariantsSchema,
  setDefaultVariantSchema,
  setVariantBarcodeSchema,
  setVariantPackageSchema,
  setVariantPackagesSchema,
  setVariantSupplierReferenceSchema,
  type AddVariantBody,
  type ChangeVariantPriceBody,
  type ChangeVariantPricesBody,
  type GenerateVariantsBody,
  type SetDefaultVariantBody,
  type SetVariantBarcodeBody,
  type SetVariantPackageBody,
  type SetVariantPackagesBody,
  type SetVariantSupplierReferenceBody,
} from "./product-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les déclinaisons d'un produit de la Folie Shop** — ajouter, générer la
 * grille, changer un prix ou plusieurs, choisir la déclinaison par défaut,
 * arrêter, réactiver, supprimer depuis l'arrêt ; poser le colis (un ou en
 * lot), le code-barres, la référence fournisseur ; lire l'historique des prix
 * (`plan-catalogue.md`, § 5.4, § 5.7, § 5.10).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/products/:id/variants…`.
 */
@Controller("admin/products/:id")
@AdminSurface("folie_shop_catalogue")
export class AdminProductVariantsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** L'historique des prix d'une déclinaison, du plus récent au plus ancien. */
  @Get("variants/:variantId/price-history")
  @AgentRead("L'historique des prix d'une déclinaison de la Folie Shop")
  priceHistory(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
  ): Promise<readonly PriceChangeView[]> {
    return this.queries.execute<GetVariantPriceHistoryQuery, readonly PriceChangeView[]>(
      new GetVariantPriceHistoryQuery(id, variantId),
    );
  }

  @Post("variants")
  @Idempotent(
    "une combinaison par déclinaison non supprimée : rejouée, la requête bute sur sa propre combinaison (409) sans rien écrire",
  )
  async add(
    @Param("id") id: string,
    @Body(new ZodBody(addVariantSchema)) body: AddVariantBody,
  ): Promise<{ readonly id: string }> {
    const variantId = await this.commands.execute<AddVariantCommand, string>(
      new AddVariantCommand(id, body),
    );
    return { id: variantId };
  }

  /** Rend les identifiants créés : vide quand toutes les combinaisons existaient déjà. */
  @Post("variants/generate")
  @Idempotent(
    "ne crée que les combinaisons absentes : rejouée, la génération trouve les siennes et ne crée rien",
  )
  async generate(
    @Param("id") id: string,
    @Body(new ZodBody(generateVariantsSchema)) body: GenerateVariantsBody,
  ): Promise<{ readonly ids: readonly string[] }> {
    const ids = await this.commands.execute<GenerateVariantsCommand, readonly string[]>(
      new GenerateVariantsCommand(id, body),
    );
    return { ids };
  }

  @Patch("variants/prices")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même prix ne change aucune déclinaison et n'inscrit rien à l'historique",
  )
  async changePrices(
    @Param("id") id: string,
    @Body(new ZodBody(changeVariantPricesSchema)) body: ChangeVariantPricesBody,
  ): Promise<void> {
    await this.commands.execute<ChangeVariantPricesCommand, void>(
      new ChangeVariantPricesCommand(id, body.variantIds, body.priceCents),
    );
  }

  @Patch("variants/:variantId/price")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même prix ne s'écrit pas et n'inscrit rien à l'historique",
  )
  async changePrice(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(changeVariantPriceSchema)) body: ChangeVariantPriceBody,
  ): Promise<void> {
    await this.commands.execute<ChangeVariantPriceCommand, void>(
      new ChangeVariantPriceCommand(id, variantId, body.priceCents),
    );
  }

  /** `parcel: null` : la déclinaison reprend le colis par défaut de sa catégorie. */
  @Patch("variants/packages")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoué, le même colis ne change aucune déclinaison")
  async setPackages(
    @Param("id") id: string,
    @Body(new ZodBody(setVariantPackagesSchema)) body: SetVariantPackagesBody,
  ): Promise<void> {
    await this.commands.execute<SetVariantPackagesCommand, void>(
      new SetVariantPackagesCommand(id, body.variantIds, body.parcel),
    );
  }

  @Patch("variants/:variantId/package")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoué, le même colis ne s'écrit pas")
  async setPackage(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(setVariantPackageSchema)) body: SetVariantPackageBody,
  ): Promise<void> {
    await this.commands.execute<SetVariantPackageCommand, void>(
      new SetVariantPackageCommand(id, variantId, body.parcel),
    );
  }

  /** `gtin: null` efface ; un code porté par une autre déclinaison est refusé (409). */
  @Patch("variants/:variantId/barcode")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même code sur la même déclinaison ne s'écrit pas (elle se reconnaît comme porteuse)",
  )
  async setBarcode(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(setVariantBarcodeSchema)) body: SetVariantBarcodeBody,
  ): Promise<void> {
    await this.commands.execute<SetVariantBarcodeCommand, void>(
      new SetVariantBarcodeCommand(id, variantId, body.gtin),
    );
  }

  @Patch("variants/:variantId/supplier-reference")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, la même référence fournisseur ne s'écrit pas")
  async setSupplierReference(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(setVariantSupplierReferenceSchema)) body: SetVariantSupplierReferenceBody,
  ): Promise<void> {
    await this.commands.execute<SetVariantSupplierReferenceCommand, void>(
      new SetVariantSupplierReferenceCommand(id, variantId, body.supplierReference),
    );
  }

  @Patch("default-variant")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, la même déclinaison par défaut ne s'écrit pas")
  async setDefault(
    @Param("id") id: string,
    @Body(new ZodBody(setDefaultVariantSchema)) body: SetDefaultVariantBody,
  ): Promise<void> {
    await this.commands.execute<SetDefaultVariantCommand, void>(
      new SetDefaultVariantCommand(id, body.variantId),
    );
  }

  @Post("variants/:variantId/discontinue")
  @HttpCode(204)
  @Idempotent("pose un état : arrêter une déclinaison arrêtée ne fait rien")
  async discontinue(@Param("id") id: string, @Param("variantId") variantId: string): Promise<void> {
    await this.commands.execute<DiscontinueVariantCommand, void>(
      new DiscontinueVariantCommand(id, variantId),
    );
  }

  @Post("variants/:variantId/reactivate")
  @HttpCode(204)
  @Idempotent("pose un état : réactiver une déclinaison active ne fait rien")
  async reactivate(@Param("id") id: string, @Param("variantId") variantId: string): Promise<void> {
    await this.commands.execute<ReactivateVariantCommand, void>(
      new ReactivateVariantCommand(id, variantId),
    );
  }

  @Post("variants/:variantId/delete")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, la déclinaison supprimée n'existe plus pour aucun geste (404), rien ne s'écrit",
  )
  async remove(@Param("id") id: string, @Param("variantId") variantId: string): Promise<void> {
    await this.commands.execute<DeleteVariantCommand, void>(
      new DeleteVariantCommand(id, variantId),
    );
  }
}
