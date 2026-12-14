import type { FolieShopVariantView } from '@lfd/backoffice-contracts';

/** Le colis que l'expédition prendra, et d'où il vient : « 180 g · catégorie ». */
export function parcelLabel(variant: FolieShopVariantView): string {
  const parcel = variant.effectiveParcel;
  if (parcel === null) {
    return 'Aucun';
  }
  const origin = parcel.source === 'variant' ? 'le sien' : 'catégorie';
  return `${parcel.weightGrams} g · ${origin}`;
}
