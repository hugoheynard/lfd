import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ChangeFolieShopSlugPayload,
  ChangeFolieShopVariantPricesPayload,
  DeclareFolieShopProductAxesPayload,
  DraftFolieShopProductPayload,
  FolieShopLocalizedInput,
  FolieShopParcel,
  FolieShopProductStatus,
  FolieShopProductSummaryView,
  FolieShopProductView,
  FolieShopSupplierReference,
  GenerateFolieShopVariantsPayload,
  FolieShopCreatedView,
  FolieShopGeneratedVariantsView,
  MoveFolieShopProductPayload,
  RenameFolieShopPayload,
  SetFolieShopDefaultVariantPayload,
  SetFolieShopFitPayload,
  SetFolieShopGarmentPayload,
  SetFolieShopImagesPayload,
  SetFolieShopProductSeoPayload,
  SetFolieShopProductionReferencePayload,
  SetFolieShopVariantBarcodePayload,
  SetFolieShopVariantPackagePayload,
  SetFolieShopVariantSupplierReferencePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from './folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/products`;

function productPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

function variantPath(id: string, variantId: string): string {
  return `${productPath(id)}/variants/${segment(variantId)}`;
}

/**
 * **Les produits de la Folie Shop** — `/folie-shop/admin/products`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.4, § 5.7). La liste et
 * le produit se lisent chacun en un appel, déclinaisons comprises ; la
 * création porte une clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class ProductsService {
  private readonly http = inject(HttpClient);

  /** Les produits d'un onglet, d'une catégorie si on la choisit, par nom français. */
  async list(
    status: FolieShopProductStatus,
    categoryId: string | null,
  ): Promise<readonly FolieShopProductSummaryView[]> {
    const params: Record<string, string> =
      categoryId === null ? { status } : { status, categoryId };
    return firstValueFrom(this.http.get<readonly FolieShopProductSummaryView[]>(BASE, { params }));
  }

  async one(id: string): Promise<FolieShopProductView> {
    return firstValueFrom(this.http.get<FolieShopProductView>(productPath(id)));
  }

  async draft(
    payload: DraftFolieShopProductPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async rename(id: string, name: FolieShopLocalizedInput): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${productPath(id)}/name`, { name } satisfies RenameFolieShopPayload),
    );
  }

  async move(id: string, categoryId: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${productPath(id)}/category`, {
        categoryId,
      } satisfies MoveFolieShopProductPayload),
    );
  }

  async declareAxes(id: string, payload: DeclareFolieShopProductAxesPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${productPath(id)}/axes`, payload));
  }

  /** `null` efface la référence de modèle. */
  async setProductionReference(
    id: string,
    productionReference: SetFolieShopProductionReferencePayload['productionReference'],
  ): Promise<void> {
    const body: SetFolieShopProductionReferencePayload = { productionReference };
    await firstValueFrom(this.http.patch<void>(`${productPath(id)}/production-reference`, body));
  }

  /** Rend les identifiants créés : vide quand toutes les combinaisons existaient. */
  async generate(
    id: string,
    payload: GenerateFolieShopVariantsPayload,
  ): Promise<FolieShopGeneratedVariantsView> {
    return firstValueFrom(
      this.http.post<FolieShopGeneratedVariantsView>(
        `${productPath(id)}/variants/generate`,
        payload,
      ),
    );
  }

  async changePrices(id: string, payload: ChangeFolieShopVariantPricesPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${productPath(id)}/variants/prices`, payload));
  }

  /** `null` : la déclinaison reprend le colis de sa catégorie. */
  async setPackage(id: string, variantId: string, parcel: FolieShopParcel | null): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${variantPath(id, variantId)}/package`, {
        parcel,
      } satisfies SetFolieShopVariantPackagePayload),
    );
  }

  /** `null` efface le code-barres. */
  async setBarcode(id: string, variantId: string, gtin: string | null): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${variantPath(id, variantId)}/barcode`, {
        gtin,
      } satisfies SetFolieShopVariantBarcodePayload),
    );
  }

  async setSupplierReference(
    id: string,
    variantId: string,
    supplierReference: FolieShopSupplierReference | null,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${variantPath(id, variantId)}/supplier-reference`, {
        supplierReference,
      } satisfies SetFolieShopVariantSupplierReferencePayload),
    );
  }

  async setDefaultVariant(id: string, variantId: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${productPath(id)}/default-variant`, {
        variantId,
      } satisfies SetFolieShopDefaultVariantPayload),
    );
  }

  async discontinue(id: string, variantId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${variantPath(id, variantId)}/discontinue`, {}));
  }

  async reactivate(id: string, variantId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${variantPath(id, variantId)}/reactivate`, {}));
  }

  /** Depuis l'état arrêté seulement. */
  async removeVariant(id: string, variantId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${variantPath(id, variantId)}/delete`, {}));
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${productPath(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${productPath(id)}/restore`, {}));
  }

  /** Supprimer : depuis l'archive seulement. */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${productPath(id)}/delete`, {}));
  }

  async setGarment(id: string, payload: SetFolieShopGarmentPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${productPath(id)}/garment`, payload));
  }

  async setFit(id: string, payload: SetFolieShopFitPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${productPath(id)}/fit`, payload));
  }

  /** La galerie générale, dans l'ordre ; vide la retire. */
  async setGallery(id: string, images: readonly string[]): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${productPath(id)}/gallery`, {
        images,
      } satisfies SetFolieShopImagesPayload),
    );
  }

  /** La galerie d'une couleur du produit, dans l'ordre ; vide la retire. */
  async setColourImages(id: string, colourId: string, images: readonly string[]): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${productPath(id)}/colours/${segment(colourId)}/media`, {
        images,
      } satisfies SetFolieShopImagesPayload),
    );
  }

  /** L'ancienne adresse reste dans l'historique et redirige. */
  async changeSlug(id: string, slug: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${productPath(id)}/slug`, {
        slug,
      } satisfies ChangeFolieShopSlugPayload),
    );
  }

  async setSeo(id: string, payload: SetFolieShopProductSeoPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${productPath(id)}/seo`, payload));
  }

  /** Refusé (409) avec chaque manque nommé ; la liste en données est dans la vue du produit. */
  async publish(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${productPath(id)}/publish`, {}));
  }

  async unpublish(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${productPath(id)}/unpublish`, {}));
  }
}
