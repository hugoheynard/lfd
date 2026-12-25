import type { UrlTree } from '@angular/router';

/** Le fragment que la landing `/pro` pose sur le lien vers la boutique. */
export const PRO_VISIT_FRAGMENT = 'pro';

/** Le premier segment de la boutique — la seule adresse où `#pro` vaut. */
const SHOP_SEGMENT = 'boutique';

/** L'adresse demande-t-elle la boutique en visite pro (`/boutique#pro`) ? */
export function isProShopUrl(url: UrlTree): boolean {
  const first = url.root.children['primary']?.segments[0]?.path;
  return first === SHOP_SEGMENT && url.fragment === PRO_VISIT_FRAGMENT;
}
