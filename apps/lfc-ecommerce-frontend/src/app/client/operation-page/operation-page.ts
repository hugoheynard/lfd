import { Component, computed, DestroyRef, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import type { AudiencePickupAddressView, ShopItemView, ShopOperationView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';
import { map } from 'rxjs/operators';

import { AuthFacade } from '../../auth/auth.facade';
import { SignInDialog } from '../../login/sign-in-dialog/sign-in-dialog';
import { ClientChrome } from '../client-chrome.service';
import { ClientLocale } from '../client-locale.service';
import { ClientCopyService, fill } from '../copy/client-copy.service';
import { operationPageCopy } from '../copy/screens/operation-page.copy';
import { screenCopy } from '../copy/shop-copy-composer';
import { formatWindow } from '../format-hour';
import { CartFulfillmentDays } from '../shop/cart-fulfillment-days.service';
import { GiftNotice } from '../shop/gift-notice/gift-notice';
import { HOUSE_MARK, HouseMark } from '../shop/house-mark/house-mark';
import { mediaSrcset, SHEET_WIDTHS, sizedMedia } from '../shop/media-source';
import { featuredOperation } from '../shop/operation-event';
import { GALETTE_ART, GALETTE_PREFIX, operationText, pickupSpan } from '../shop/operations';
import { OrderDoors } from '../shop/order-doors';
import { ServicePoints } from '../shop/pickup-points.store';
import { PieceRequest } from '../shop/piece-request.service';
import { PieceSheetHost } from '../shop/piece-sheet-host/piece-sheet-host';
import { objectPositionOf } from '../shop/shelf-display';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { ServiceDayNotice } from '../shop/service-day-notice';
import { ShelfGrid } from '../shop/shop-page/shelf-grid/shelf-grid';
import { BOOKING_ANCHOR, GaletteBooking } from './galette-booking/galette-booking';
import { GaletteExtras } from './galette-extras/galette-extras';
import { GiftBand } from './gift-band/gift-band';
import { OperationCountdown } from './operation-countdown/operation-countdown';

/** Le paramètre de la route `/operation/:key`. */
export const OPERATION_KEY_PARAM = 'key';

/** La donnée de route d'une adresse de famille : le début des clés qu'elle montre. */
export const OPERATION_FAMILY_DATA = 'operationFamily';

/** Où revient un professionnel après sa connexion : l'accueil, comme depuis `/pro`. */
const AFTER_SIGN_IN = '/bienvenue';

/**
 * Les galettes des rois se reconnaissent à leur clé (`galette-2027`). Elles
 * seules portent le tirage de la fève, et le dessin tant que l'opération n'a
 * pas de photo. Toute autre opération a la même page, sans ces deux-là.
 */

/** L'image d'en-tête, et sa nature : une photo remplit le fond, un dessin tient entier. */
interface HeroImage {
  readonly src: string;
  readonly srcset: string;
  readonly position: string;
  readonly drawn: boolean;
}

/** Une maison où retirer. */
interface House {
  readonly id: string;
  readonly name: string;
  readonly street: string;
  readonly town: string;
  readonly hours: string | null;
}

/**
 * **La page d'une opération** (`/operation/:key`, et `/galette-des-rois`, G4 de
 * `documentation/operations-datees/plan-galette-des-rois-b2c.md`).
 *
 * Elle assemble : l'opération et ses articles viennent du catalogue déjà servi
 * au lecteur, la grille du rayon porte les prix, les limites et l'ajout au
 * panier, et `OrderDoors` pose les questions du jour et de la maison.
 *
 * Avant l'ouverture, les articles se voient et ne se commandent pas : c'est
 * l'état `announced` de l'opération, que la tuile sait déjà dire.
 */
@Component({
  selector: 'app-operation-page',
  imports: [
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    GaletteBooking,
    GaletteExtras,
    GiftBand,
    GiftNotice,
    HouseMark,
    OperationCountdown,
    PieceSheetHost,
    ShelfGrid,
  ],
  templateUrl: './operation-page.html',
  styleUrl: './operation-page.scss',
})
export class OperationPage {
  private readonly catalogue = inject(ShopCatalogue);
  private readonly points = inject(ServicePoints);
  private readonly doors = inject(OrderDoors);
  private readonly pieces = inject(PieceRequest);
  private readonly panels = inject(FoldPanelHostService);
  private readonly auth = inject(AuthFacade);
  private readonly locale = inject(ClientLocale);
  private readonly t = inject(ClientCopyService).t;
  protected readonly c = screenCopy('operationPage', operationPageCopy);

  private readonly route = inject(ActivatedRoute);
  /** La clé de l'adresse, ou `null` sur l'adresse d'une famille (`/galette-des-rois`). */
  private readonly askedKey = toSignal(
    this.route.paramMap.pipe(map((params) => params.get(OPERATION_KEY_PARAM))),
    { initialValue: null },
  );
  private readonly family = toSignal(
    this.route.data.pipe(map((data) => familyOf(data[OPERATION_FAMILY_DATA]))),
    { initialValue: null },
  );

  protected readonly status = this.catalogue.status;
  protected readonly operation = computed(() => {
    const key = this.askedKey();
    const family = this.family();
    if (key !== null) {
      return this.catalogue.operationOf(key);
    }
    // L'adresse d'une famille montre l'opération du moment, d'une année sur l'autre.
    return family === null
      ? null
      : featuredOperation(this.catalogue.operations().filter((op) => op.key.startsWith(family)));
  });

  protected readonly name = computed(() => {
    const operation = this.operation();
    return operation === null ? '' : operationText(operation.name, this.locale.current());
  });

  protected readonly lede = computed(() => {
    const lede = this.operation()?.lede ?? null;
    return lede === null ? '' : operationText(lede, this.locale.current());
  });

  protected readonly pickupWindow = computed(() => {
    const operation = this.operation();
    const copy = this.t();
    return operation === null
      ? ''
      : fill(copy.shop.operationPickupWindow, {
          span: pickupSpan(operation, this.locale.current(), copy),
        });
  });

  /** Les articles servis, dans l'ordre voulu par l'opération. */
  protected readonly items = computed(() =>
    (this.operation()?.skus ?? []).flatMap((sku) => this.catalogue.itemOf(sku) ?? []),
  );

  /**
   * Les galettes, et ce que l'opération vend à côté : le premier article de la
   * sélection dit le rayon des galettes, un autre rayon est un à-côté (le cidre).
   */
  protected readonly galettes = computed(() =>
    this.items().filter((item) => item.shelfId === this.items()[0]?.shelfId),
  );
  protected readonly extras = computed(() =>
    this.items().filter((item) => item.shelfId !== this.items()[0]?.shelfId),
  );

  protected readonly isGalette = computed(
    () => this.operation()?.key.startsWith(GALETTE_PREFIX) === true,
  );

  protected readonly image = computed<HeroImage | null>(() => {
    const operation = this.operation();
    return operation === null ? null : heroImageOf(operation, this.isGalette(), this.items());
  });

  /** Le dessin à côté du titre : la galette couronnée garde le sien, même sur une photo. */
  protected readonly drawing = computed(() => {
    const image = this.image();
    if (image?.drawn === true) {
      return image.src;
    }
    return this.isGalette() ? GALETTE_ART : null;
  });

  protected readonly houses = computed(() => this.points.pickups().map(houseOf));

  protected readonly canChooseDay = computed(
    () => this.operation()?.state === 'open' && this.items().length > 0 && this.doors.pickupOpen(),
  );

  /** La galette se réserve en une carte, tant qu'elle s'annonce ou se vend. */
  protected readonly bookable = computed(
    () => this.isGalette() && this.operation()?.state !== 'closed' && this.items().length > 0,
  );

  /** Un professionnel non connecté est un visiteur : on lui montre sa porte. */
  protected readonly showsProDoor = computed(() => !this.auth.isAuthenticated());

  constructor() {
    // Les jours proposés suivent l'opération des articles du panier (D6).
    inject(CartFulfillmentDays);
    // Page ouverte quand l'heure limite tombe : les jours se relisent.
    inject(ServiceDayNotice);
    this.dressChrome();
    void this.catalogue.hydrate();
    void this.points.hydrate();

    const title = inject(Title);
    effect(() => {
      const name = this.name();
      if (name !== '') {
        title.setTitle(`${name} — La Folie Coffee`);
      }
    });
  }

  /** L'heure est passée : le rayon dit si les commandes sont ouvertes. */
  protected refresh(): void {
    void this.catalogue.refreshIfStale();
  }

  protected retry(): void {
    void this.catalogue.hydrate();
  }

  protected openPiece(sku: string): void {
    this.pieces.open(sku);
  }

  /** Sur la galette, l'en-tête mène à la carte, qui demande le jour après la taille. */
  protected chooseDay(): void {
    if (this.bookable()) {
      document.getElementById(BOOKING_ANCHOR)?.scrollIntoView({ block: 'start' });
      return;
    }
    void this.doors.startPickup();
  }

  protected signIn(): void {
    SignInDialog.open(this.panels, AFTER_SIGN_IN);
  }

  /** L'accroche d'encre suit la barre, comme sur `/bienvenue` : ni lèvre, ni bande fixe. */
  private dressChrome(): void {
    const chrome = inject(ClientChrome);
    effect(() => chrome.kicker.set(this.name()));
    effect(() => chrome.menu.set(this.auth.isAuthenticated()));
    chrome.back.set(null);
    chrome.bandLip.set(false);
    chrome.bandNarrow.set(false);
    inject(DestroyRef).onDestroy(() => {
      chrome.bandLip.set(true);
      chrome.bandNarrow.set(true);
    });
  }
}

/** La famille d'une adresse, ou `null` pour l'adresse d'une opération précise. */
function familyOf(raw: unknown): string | null {
  return typeof raw === 'string' ? raw : null;
}

/**
 * La photo de l'opération, sinon la première de ses articles, sinon un dessin.
 * La photo se pose en fond, le dessin à côté du titre.
 */
function heroImageOf(
  operation: ShopOperationView,
  isGalette: boolean,
  items: readonly ShopItemView[],
): HeroImage {
  const image = operation.image ?? items.find((item) => item.image !== null)?.image ?? null;
  if (image === null) {
    return {
      src: isGalette ? GALETTE_ART : HOUSE_MARK,
      srcset: '',
      position: 'center',
      drawn: true,
    };
  }
  return {
    src: sizedMedia(image.url, SHEET_WIDTHS[0]),
    srcset: mediaSrcset(image.url, SHEET_WIDTHS),
    position: objectPositionOf(image),
    drawn: false,
  };
}

function houseOf(point: AudiencePickupAddressView): House {
  const opening = point.opening.publicOpening;
  return {
    id: point.id,
    name: point.label || point.ville,
    street: point.ligne1,
    town: `${point.codePostal} ${point.ville}`,
    hours: opening === null ? null : formatWindow(opening.start, opening.end, ''),
  };
}
