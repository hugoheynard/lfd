import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { AudiencePickupAddressView, ShopImageView } from '@lfd/contracts';
import type { ShopFeaturedItemView } from '@lfd/shop-contracts';
import {
  FoldButtonComponent,
  FoldHeroCardComponent,
  FoldIconComponent,
  FoldLinkComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { HOME_PAGE } from '@lfd/storefront-layout';
import type { StorefrontImage as DoorImage } from '@lfd/contracts';
import { AuthFacade } from '../../auth/auth.facade';
import { SignInDialog } from '../../login/sign-in-dialog/sign-in-dialog';
import { ClientChrome } from '../client-chrome.service';
import { fill } from '../copy/client-copy.service';
import { ClientLocale } from '../client-locale.service';
import { accueilPublicCopy } from '../copy/screens/accueil-public.copy';
import { CallDialog } from '../shop/call-dialog/call-dialog';
import { ContactDialog } from '../shop/contact-dialog/contact-dialog';
import { ContactSettingsStore, contactFor, telHref } from '../shop/contact-settings.store';
import { ProFeaturedCard } from './pro-featured-card/pro-featured-card';
import { proLandingCopy } from '../copy/screens/pro-landing.copy';
import { screenCopy } from '../copy/shop-copy-composer';
import { bestPickupDiscount, discountLabel, pickupDiscountName } from '../shop/pickup-discount';
import { mediaSrcset, SHEET_WIDTHS, sizedMedia } from '../shop/media-source';
import { ShopStorefront } from '../shop/storefront/shop-storefront.store';
import { ProFeaturedGateway } from '../shop/pro-featured.gateway';
import { ProPickupListGateway } from '../shop/pro-pickup-list.gateway';
import { houseMarkArt, named, objectPositionOf } from '../shop/shelf-display';

/**
 * Un incontournable tel que la carte éditoriale le pose : l'ouverture (la
 * grande image), sinon la vignette, sinon l'illustration du rayon.
 */
export interface FeaturedCard {
  readonly sku: string;
  readonly name: string;
  readonly note: string | null;
  readonly label: string;
  readonly src: string;
  readonly srcset: string;
  readonly position: string;
}

/** L’image d’un incontournable : l’ouverture, sinon la vignette, sinon le logo de la maison. */
export function artOfFeatured(item: ShopFeaturedItemView): ShopImageView {
  const photo = item.image ?? item.thumbnail;
  return photo ? named(photo, item.name) : houseMarkArt();
}

/** Une photo de porte en valeur CSS, à la largeur d'une fiche ; `null` sans photo. */
function photoOf(image: DoorImage | ShopImageView | null | undefined): string | null {
  return image ? `url(${JSON.stringify(sizedMedia(image.url, SHEET_WIDTHS[1]))})` : null;
}

/** Son recadrage (`background-position`) ; `null` sans photo. */
function focusOf(image: DoorImage | ShopImageView | null | undefined): string | null {
  return image ? objectPositionOf(image) : null;
}

/**
 * Les largeurs d'une carte éditoriale : jusqu'à une demi-feuille au bureau,
 * toute la largeur d'un téléphone — et leur double pour la haute densité.
 */
export const FEATURED_WIDTHS = [560, 1120] as const;

/**
 * Où revient un pro après connexion : l'accueil, `/bienvenue` (Hugo,
 * 2026-10-20 : « quand je me connecte depuis /pro ça m'amène à /mon-compte au
 * lieu de bienvenue »). Ce n'est PAS la cible de l'inscription pro
 * (`AFTER_ENTRY_PRO`, `accueil-page.ts`), qui mène à Mon compte pour compléter
 * un dossier neuf : se connecter n'est pas s'inscrire.
 */
export const PRO_HOME = '/bienvenue';

/** L'inscription, ouverte du côté pro (`#pro`, cf. `accueil-page.ts`). */
export const PRO_REGISTER = '/inscription#pro';

/** La boutique, ouverte aux visiteurs (sans garde). */
export const SHOP = '/boutique';

/**
 * **L'accueil pro public** (`/pro`) — la page vers laquelle l'agence web envoie
 * un professionnel non connecté (Hugo, 2026-10-19).
 *
 * 🔴 RIEN DU COMPTE N'Y EST LU. Les portes de `/bienvenue` sont remplies selon
 * le statut du client connecté ; un visiteur n'en a pas. Les deux modes sont
 * écrits dans la copie, et la seule lecture est publique : les points de
 * retrait ouverts aux pros (`GET /pickup-addresses?audience=pro`), qui
 * précisent la carte du retrait. Échec ou liste vide : elle garde ses mots
 * génériques — pas d'erreur rouge sur une page d'accueil.
 *
 * Même châssis que `/bienvenue` : pas de `fold-page-layout` ni de bandeau
 * `clientBanner`, l'accroche d'encre vit dans la page et la lèvre s'éteint.
 */
@Component({
  selector: 'app-pro-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldHeroCardComponent,
    FoldIconComponent,
    FoldLinkComponent,
    FoldLoadingStateComponent,
    ProFeaturedCard,
    RouterLink,
  ],
  templateUrl: './pro-landing.html',
  styleUrl: './pro-landing.scss',
})
export class ProLanding {
  protected readonly c = screenCopy('proLanding', proLandingCopy);
  protected readonly registerHref = PRO_REGISTER;

  /**
   * Les mots de `/bienvenue` que cette page reprend sans les redire : les deux
   * verbes du contact (« Appeler », « Écrire »).
   */
  protected readonly welcome = screenCopy('accueilPublic', accueilPublicCopy);

  private readonly locale = inject(ClientLocale);
  private readonly contactSettings = inject(ContactSettingsStore);

  /**
   * Les numéros et les deux verbes du contact, tels que `/bienvenue` les
   * compose (`accueil-public.ts`, `contact`, relu le 2026-10-19) : la carte
   * des pros, `GET /contact-settings?audience=pro`, pour un visiteur ; un
   * client connecté lit la sienne (`GET /me/contact-settings`, Hugo,
   * 2026-11-01). Aucun numéro réglé, aucun geste d'appel (plus de repli,
   * Hugo 2026-10-26).
   */
  protected readonly contact = computed(() => {
    return contactFor(
      this.contactSettings.settings(),
      this.locale.current(),
      this.welcome().contact,
    );
  });

  protected readonly telHref = telHref;

  /** Plusieurs numéros : « Nous appeler », comme la bande de `/bienvenue`. */
  protected call(): void {
    CallDialog.open(this.panels, { phones: this.contact().phones });
  }

  /** « Nous écrire », le même dialogue que sur `/bienvenue`. */
  protected write(): void {
    ContactDialog.open(this.panels);
  }

  protected readonly shop = SHOP;

  /** `null` tant que la lecture court ; vide si elle échoue. */
  private readonly points = signal<readonly AudiencePickupAddressView[] | null>(null);
  protected readonly pointsLoading = computed(() => this.points() === null);

  /** « 3 points de retrait », ou le nom du seul — `null` sans point lu. */
  protected readonly pointsLine = computed(() => {
    const points = this.points() ?? [];
    const copy = this.c().pickupPoints;
    const [only] = points;
    if (only === undefined) return null;
    return points.length === 1
      ? fill(copy.one, { place: only.label || only.ville })
      : fill(copy.many, { count: String(points.length) });
  });

  /** La meilleure remise pro, sinon la mention générique de la carte. */
  protected readonly pickupNote = computed(() => {
    const best = bestPickupDiscount(this.points() ?? []);
    return best === null
      ? this.c().pickup.note
      : (pickupDiscountName(best, this.locale.current()) ??
          fill(this.c().pickupPoints.discount, { value: discountLabel(best.adjustment) }));
  });

  /** `null` tant que la lecture court ; vide si elle échoue — la section se tait. */
  private readonly featuredItems = signal<readonly ShopFeaturedItemView[] | null>(null);
  protected readonly featuredLoading = computed(() => this.featuredItems() === null);

  /** Les cartes des incontournables, aux tailles de la carte éditoriale. */
  protected readonly featured = computed<readonly FeaturedCard[]>(() =>
    (this.featuredItems() ?? []).map((item) => {
      const art = artOfFeatured(item);
      return {
        sku: item.sku,
        name: item.name,
        note: item.note,
        label: fill(this.c().featured.signInLabel, { name: item.name }),
        src: sizedMedia(art.url, FEATURED_WIDTHS[0]),
        srcset: mediaSrcset(art.url, FEATURED_WIDTHS),
        position: objectPositionOf(art),
      };
    }),
  );

  /**
   * Les photos des deux portes, celles de `/bienvenue` (`accueil-public.ts`,
   * `doorPhoto`/`courierPhoto`, relu le 2026-10-19) : la page `home` de la
   * vitrine, servie à la largeur d'une fiche, recadrée sur son point focal.
   * `null` sans photo : la carte garde son aplat.
   */
  private readonly storefront = inject(ShopStorefront);
  private readonly homePage = computed(() => {
    const state = this.storefront.stateOf(HOME_PAGE);
    return state?.status === 'ready' ? state.page : null;
  });
  /**
   * Sans photo réglée, une porte prend celle d'un incontournable (Hugo,
   * 2026-10-27 : « par défaut ») — le premier pour le retrait, le second pour
   * la livraison. Une photo de la médiathèque seulement, jamais un dessin.
   */
  private readonly fallbackDoor = (rank: number) => this.featuredItems()?.[rank]?.image ?? null;
  private readonly pickupImage = computed(
    () => this.homePage()?.pickupDoorImage ?? this.fallbackDoor(0),
  );
  private readonly courierImage = computed(
    () => this.homePage()?.deliveryDoorImage ?? this.fallbackDoor(1),
  );
  protected readonly pickupPhoto = computed(() => photoOf(this.pickupImage()));
  protected readonly pickupPosition = computed(() => focusOf(this.pickupImage()));
  protected readonly courierPhoto = computed(() => photoOf(this.courierImage()));
  protected readonly courierPosition = computed(() => focusOf(this.courierImage()));

  private readonly auth = inject(AuthFacade);
  private readonly router = inject(Router);
  private readonly panels = inject(FoldPanelHostService);

  constructor() {
    const chrome = inject(ClientChrome);
    effect(() => chrome.kicker.set(this.c().kicker));
    chrome.back.set(null);
    // Le menu suit la reconnaissance, comme sur `/bienvenue`.
    effect(() => chrome.menu.set(this.auth.isAuthenticated()));
    // L'accroche d'encre suit la barre : ni lèvre, ni bande fixe en pile.
    chrome.bandLip.set(false);
    chrome.bandNarrow.set(false);
    // La page porte déjà en grand l'entrée et la commande : la barre ne les
    // double pas (Hugo, 2026-10-19).
    chrome.cart.set(false);
    chrome.entry.set(false);
    void this.contactSettings.hydrate('pro');
    // La page `home` de la vitrine, comme `/bienvenue` : relue si le lecteur change.
    effect(() => {
      this.storefront.reader();
      untracked(() => void this.storefront.load(HOME_PAGE));
    });
    inject(ProPickupListGateway)
      .list()
      .then(
        (points) => this.points.set(points),
        () => this.points.set([]),
      );
    inject(ProFeaturedGateway)
      .list()
      .then(
        (items) => this.featuredItems.set(items),
        () => this.featuredItems.set([]),
      );
    inject(DestroyRef).onDestroy(() => {
      chrome.bandLip.set(true);
      chrome.bandNarrow.set(true);
      chrome.cart.set(true);
      chrome.entry.set(true);
    });
  }

  /**
   * La connexion de toute la boutique (`SignInDialog`), retour sur l'accueil de
   * l'espace pro. Déjà reconnu, on n'a rien à lui redemander : on l'y mène.
   */
  protected signIn(): void {
    if (this.auth.isAuthenticated()) {
      void this.router.navigateByUrl(PRO_HOME);
      return;
    }
    SignInDialog.open(this.panels, PRO_HOME);
  }
}
