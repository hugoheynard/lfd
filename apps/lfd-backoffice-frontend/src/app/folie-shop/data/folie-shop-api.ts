import { B2B_API_BASE } from '../../api/api-config';

/**
 * Les routes d'administration du catalogue de la Folie Shop : montées sous
 * `/folie-shop` par le bloc, `admin` dit l'audience
 * (`documentation/folie-shop/plan-catalogue.md`, § 3).
 */
export const FOLIE_SHOP_ADMIN_BASE = `${B2B_API_BASE}/folie-shop/admin`;

/** Un segment d'adresse sûr : un identifiant ou un code de taille. */
export function segment(value: string): string {
  return encodeURIComponent(value);
}
