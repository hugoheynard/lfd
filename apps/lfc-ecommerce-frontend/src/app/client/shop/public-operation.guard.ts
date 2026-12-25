import { inject, Injector } from '@angular/core';
import {
  Router,
  type ActivatedRouteSnapshot,
  type CanActivateFn,
  type UrlTree,
} from '@angular/router';
import { PRODUCT_SEGMENT } from '@lfd/shop-contracts/product-path';
import { firstValueFrom } from 'rxjs';

import { AuthFacade } from '../../auth/auth.facade';
import { ClientAudience } from '../client-audience.service';
import { ClientContext } from '../client-context.service';
import { workspaceKnown } from '../workspace-known';
import { operationPath } from './operation-path';
import { OrderOpeningStore } from './order-opening.store';
import { PIECE_SKU_PARAM } from './piece-route';
import { isProShopUrl } from './pro-shop-url';
import { ShopCatalogue } from './shop-catalogue.store';

/**
 * Le délai au bout duquel on cesse d'attendre le réglage : illisible, l'accueil
 * et la boutique s'ouvrent, et le serveur tient le reste (il ne sert que
 * l'opération, et refuse un autre article).
 */
export const OPENING_WAIT_MS = 1_500;

/**
 * **Une opération seule pour les particuliers** (G4 de
 * `documentation/operations-datees/plan-galette-des-rois-b2c.md`) : tant qu'une
 * clé est posée, `/bienvenue` et `/boutique` les renvoient à sa page. Sans clé,
 * elle ne fait rien.
 *
 * Laissés passer :
 * - un client servi en pro ;
 * - un visiteur en visite pro (`/boutique#pro`), lue sur `state.url` :
 *   `ProVisit.active()` ne suit l'adresse qu'à `ResolveEnd`, après les gardes ;
 * - un connecté dont l'espace reste inconnu au bout de l'attente ;
 * - la fiche d'un article que l'opération vend (`/boutique/article/<sku>`).
 */
export const publicOperationGuard: CanActivateFn = async (_route, state) => {
  // Tout ce qui s'injecte l'est AVANT le premier `await`.
  const opening = inject(OrderOpeningStore);
  const auth = inject(AuthFacade);
  const context = inject(ClientContext);
  const audience = inject(ClientAudience);
  const router = inject(Router);
  const injector = inject(Injector);

  await settledWithin(opening.hydrate(), OPENING_WAIT_MS);
  const key = opening.b2cOperationKey();
  if (key === null) {
    return true;
  }
  const url = router.parseUrl(state.url);
  if (await firstValueFrom(auth.authGate$())) {
    await workspaceKnown(context.prefix, injector);
    if (audience.current() !== 'b2c') {
      return true;
    }
  } else if (isProShopUrl(url)) {
    return true;
  }
  const sku = pieceSkuOf(url);
  if (sku !== null) {
    const catalogue = injector.get(ShopCatalogue);
    await catalogue.hydrate();
    if (catalogue.itemOf(sku) !== null) {
      return true;
    }
  }
  return router.parseUrl(operationPath(key));
};

/**
 * Quand rejouer la garde sur `/boutique`, qui reste montée derrière une fiche :
 * la visite pro qui cesse (`#pro` quitte l'adresse), et la fiche qui se ferme.
 */
export function rejudgeShop(from: ActivatedRouteSnapshot, to: ActivatedRouteSnapshot): boolean {
  return from.fragment !== to.fragment || (showsPiece(from) && !showsPiece(to));
}

function showsPiece(shop: ActivatedRouteSnapshot): boolean {
  return shop.firstChild?.paramMap.has(PIECE_SKU_PARAM) === true;
}

function pieceSkuOf(url: UrlTree): string | null {
  const segments = url.root.children['primary']?.segments ?? [];
  return segments[1]?.path === PRODUCT_SEGMENT ? (segments[2]?.path ?? null) : null;
}

/** Attend la fin de `work`, au plus `ms`. */
async function settledWithin(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    work,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, ms);
    }),
  ]);
  clearTimeout(timer);
}
