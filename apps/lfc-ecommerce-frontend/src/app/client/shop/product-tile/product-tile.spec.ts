import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CompanyView } from '@lfd/contracts';

import { ClientCompany } from '../../client-company.service';

import { FR } from '../../copy/fr';
import {
  hydrateWith,
  LOCKED_ITEM,
  operationCatalogue,
  TEST_ITEMS,
  testOperationItem,
} from '../shop-catalogue.fixture';
import { ShopCatalogue } from '../shop-catalogue.store';
import type { ShopItemView, ShopOperationState } from '@lfd/contracts';
import { provideHttpClient } from '@angular/common/http';
import { ShopAllergenDisplay } from '../storefront/allergen-display.service';
import { ProductTile } from './product-tile';

describe('ProductTile', () => {
  let fixture: ComponentFixture<ProductTile>;

  const priceText = (): string =>
    (fixture.nativeElement as HTMLElement).querySelector('.price')?.textContent?.trim() ?? '';

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ProductTile] });
    fixture = TestBed.createComponent(ProductTile);
    // 1,40 € HT à 5,5 % — le premier article de la vitrine de test.
    fixture.componentRef.setInput('product', TEST_ITEMS[0]);
    fixture.detectChanges();
  });

  // Sans photo, le logo de la maison (Hugo, 2026-10-28) ; une photo n'est jamais remplacée.
  it('montre le logo de la maison quand l’article n’a pas de photo', () => {
    const img = (fixture.nativeElement as HTMLElement).querySelector('.photo img');
    expect(img?.getAttribute('src')).toBe('brand/lfc-mark.png');
    expect(img?.hasAttribute('data-house-mark')).toBe(true);
  });

  it('garde la photo quand l’article en a une', () => {
    const url = 'https://media.example/products/croissant.jpg';
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      image: { url, alt: 'Un croissant', width: null, height: null },
    });
    fixture.detectChanges();
    const img = (fixture.nativeElement as HTMLElement).querySelector('.photo img');
    expect(img?.getAttribute('src')).toContain('croissant.jpg');
    expect(img?.hasAttribute('data-house-mark')).toBe(false);
  });

  /**
   * 🔴 **Le rayon d'un PARTICULIER est en TTC, et il le DIT** (D13,
   * 2026-09-21).
   *
   * Un prix alimentaire affiché sans mention se lit TTC en France ; la mention
   * est donc obligatoire dans les deux sens, et c'est elle qui empêche le même
   * nombre de vouloir dire deux choses.
   *
   * ⚠️ Ce cas exigeait l'inverse — « affiche le prix HORS TAXE » — et c'était
   * honnête sans être juste : un particulier ne récupère pas la taxe, et lui
   * demander d'ajouter 5,5 % de tête devant un rayon est une façon de ne pas
   * vendre. Le montant vient du SERVEUR (`unitPriceTtcCents`), passé par la
   * ventilation de la caisse : le dériver ici l'aurait fait diverger du panier
   * d'un centime.
   *
   * Sans société injectée, `ShopPriceBasis` lit « particulier » — la même
   * déduction que le serveur.
   */
  it('affiche le prix TTC à un particulier, mention comprise', () => {
    expect(priceText()).toBe('1,48 € TTC');
  });

  it('écrit finement le prix au kilo sous le prix d’une pièce qui en a un', () => {
    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], publicPricePerKgTtcCents: 1_590 });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(priceText()).toBe('1,48 € TTC');
    expect(el.querySelector('.per-kilo')?.textContent?.trim()).toBe('15,90 € TTC / kg');
  });

  /**
   * Régression : le kilo barré n'existait que sur la fiche ; la vignette
   * montrait le kilo promu sans le kilo saisi (vu par Hugo le 2026-11-04).
   */
  it('sous une promotion, barre le kilo saisi sur la vignette aussi, et le dit en une phrase', () => {
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      publicPricePerKgTtcCents: 790,
      catalogPricePerKgTtcCents: 990,
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-per-kilo-was]')?.textContent?.trim()).toBe('9,90 €');
    expect(el.querySelector('[data-per-kilo-was]')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('[data-per-kilo] .sr-only')?.textContent?.trim()).toBe(
      'Ancien prix au kilo : 9,90 €, nouveau prix au kilo : 7,90 € TTC / kg',
    );
  });

  it('sans kilo barré servi, aucune rature sur le kilo de la vignette', () => {
    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], publicPricePerKgTtcCents: 1_590 });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-per-kilo-was]')).toBeNull();
    expect(el.querySelector('[data-per-kilo] .sr-only')).toBeNull();
  });

  // Plan quantité minimale, Q4 : le minimum se dit sous le prix de la vignette.
  it('écrit finement le minimum de pièces sous le prix', () => {
    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], minQuantity: 6 });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-minimum]')?.textContent?.trim()).toBe('Minimum 6 pièces');
  });

  // Lot L10 du plan des promotions : une promotion d'acheminement se MENTIONNE,
  // et le prix du rayon ne la compte pas. Depuis `plan-texte-de-la-vignette.md`,
  // elle se dit par son texte réglé, sinon par la valeur seule.
  it('mentionne le texte réglé, sinon la valeur seule, au prix inchangé', () => {
    const before = priceText();
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      fulfillmentOffers: [
        { effect: { kind: 'percent', basisPoints: 2_000 }, text: '−20 % client Folie Coffee' },
        { effect: { kind: 'amount', millicents: 500_000 } },
      ],
    });
    fixture.detectChanges();

    const offers = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-fulfillment-offer]'),
    ].map((node) => node.textContent?.trim());
    expect(offers).toEqual(['−20 % client Folie Coffee', '−5,00 €']);
    expect(priceText()).toBe(before);
  });

  it('ne dit qu’une fois deux offres qui se disent pareil', () => {
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      fulfillmentOffers: [
        { effect: { kind: 'percent', basisPoints: 2_000 } },
        { effect: { kind: 'percent', basisPoints: 2_000 } },
      ],
    });
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[data-fulfillment-offer]'),
    ).toHaveLength(1);
  });

  it('ne dit aucun minimum sans minimum', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-minimum]')).toBeNull();
  });

  it('ne dit aucun prix au kilo quand le référentiel n’en a pas saisi', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('.per-kilo')).toBeNull();
  });

  /** P4 de `vente-au-poids.md` : au poids, l'étiquette est au kilo et la pastille en grammes. */
  it('dit le prix au kilo et la quantité en grammes pour un article au poids', () => {
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      unitPriceTtcCents: 1_240,
      saleUnit: 'weight',
      weightStepGrams: 50,
      weightMinGrams: null,
    });
    fixture.componentRef.setInput('quantity', 500);
    fixture.detectChanges();

    expect(priceText()).toBe('12,40 € TTC / kg');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.count')?.textContent?.trim(),
    ).toBe('500 g');
  });

  it('porte la mention dans la langue affichée', () => {
    expect(priceText().endsWith(FR.shop.ttcSuffix)).toBe(true);
  });

  /**
   * La mention QUALIFIE le montant, elle ne le double pas : elle vit dans son
   * propre élément pour porter un registre plus discret. Écrite du même corps,
   * elle pesait autant que le prix qu'on vient lire.
   */
  it('sépare la mention du montant, pour pouvoir la rendre discrète', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.price-ht')?.textContent?.trim()).toBe(FR.shop.ttcSuffix);
    // Le montant seul, sans la mention collée dedans.
    //
    // Lu par SOUSTRACTION plutôt qu'au premier nœud : depuis qu'un tarif
    // catalogue barré peut précéder le prix, `firstChild` n'est plus le
    // montant. Viser une position dans le DOM faisait dépendre ce cas de
    // l'ordre des fragments, alors qu'il n'éprouve que leur séparation.
    const price = el.querySelector('.price');
    const suffix = el.querySelector('.price-ht')?.textContent ?? '';
    expect((price?.textContent ?? '').replace(suffix, '').trim()).toBe('1,48 €');
  });

  /**
   * 🔴 **Un PROFESSIONNEL garde le hors taxe** — l'autre moitié de D13, et
   * celle qu'aucun test ne tenait.
   *
   * Un pro récupère la taxe, raisonne sa marge sur le hors taxe, et le retrouve
   * tel quel sur sa facture. Lui montrer un TTC lui demanderait de refaire le
   * calcul à chaque ligne.
   *
   * Sans ce cas, basculer toute la boutique en TTC passerait au vert : les
   * quatre cas d'à côté ne décrivent qu'un particulier, et c'est exactement le
   * genre de demi-couverture qui laisse une régression traverser.
   */
  it('🔴 garde le HORS TAXE pour un professionnel', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductTile],
      providers: [
        {
          provide: ClientCompany,
          useValue: { company: signal<Partial<CompanyView>>({ status: 'active' }) },
        },
      ],
    });
    const pro = TestBed.createComponent(ProductTile);
    pro.componentRef.setInput('product', TEST_ITEMS[0]);
    pro.detectChanges();

    const text =
      (pro.nativeElement as HTMLElement).querySelector('.price')?.textContent?.trim() ?? '';
    expect(text).toBe('1,40 € HT');
  });

  /**
   * 🔴 **Le hors taxe d'un pro est EXACT, barré compris** (plan
   * `plan-remise-par-ligne.md`, § 18.6, option (b), 2026-11-01) : −12 % sur
   * 0,93 € fait 0,8184 €, jamais 0,82 €.
   */
  it('🔴 écrit le prix exact d’un pro, et le tarif barré dans la même échelle', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProductTile],
      providers: [
        {
          provide: ClientCompany,
          useValue: { company: signal<Partial<CompanyView>>({ status: 'active' }) },
        },
      ],
    });
    const pro = TestBed.createComponent(ProductTile);
    pro.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      unitPriceMillicents: 81_840,
      catalogPriceMillicents: 93_000,
    });
    pro.detectChanges();
    const el = pro.nativeElement as HTMLElement;

    expect(el.querySelector('.price .sr-only')?.textContent?.trim()).toBe(
      'Ancien prix : 0,93 €, nouveau prix : 0,8184 € HT',
    );
  });

  /**
   * 🔴 **Rien n'est barré tant qu'il n'y a rien à barrer.**
   *
   * Le serveur ne remplit `catalogPriceMillicents` que sur les articles où le
   * prix servi diffère du tarif — c'est-à-dire sur ceux qu'un client a
   * négociés. Une rature qui apparaîtrait partout ne dirait plus rien, et la
   * tuile ne doit pas en inventer une à partir d'un champ absent.
   */
  /**
   * Régression (2026-11-01, production) : un particulier lisait 71,09 € barré
   * au-dessus de 60,00 € TTC — le tarif HT d'un article à 75,00 € TTC, −20 %.
   */
  it('barre le tarif TTC chez un particulier, jamais le HT', () => {
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      unitPriceMillicents: 5_687_200,
      unitPriceTtcCents: 6_000,
      catalogPriceMillicents: 7_109_000,
      catalogPriceTtcCents: 7_500,
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.price-was')?.textContent?.trim()).toBe('75,00 €');
  });

  /** Régression (2026-11-02) : avec un prix barré, le « − + » était rogné. */
  it('descend le « − + » sous un prix barré, et seulement là', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.foot')?.classList.contains('stacked')).toBe(false);

    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      unitPriceMillicents: 5_687_200,
      unitPriceTtcCents: 6_000,
      catalogPriceMillicents: 7_109_000,
      catalogPriceTtcCents: 7_500,
    });
    fixture.detectChanges();

    expect(el.querySelector('.foot')?.classList.contains('stacked')).toBe(true);
  });

  it('ne barre RIEN sur un article que le client paie au tarif', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.price-was')).toBeNull();
    expect(el.querySelector('.price .sr-only')).toBeNull();
  });

  /** RGAA 3.1 (lot A5) : la rature ne s'entend pas, une phrase la dit. */
  it('dit l’ancien et le nouveau prix au lecteur d’écran, et cache le doublon', () => {
    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      catalogPriceMillicents: 155_560,
      catalogPriceTtcCents: 164,
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.price .sr-only')?.textContent?.trim()).toBe(
      'Ancien prix : 1,64 €, nouveau prix : 1,48 € TTC',
    );
    expect(el.querySelector('.price-was')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.price-ht')?.getAttribute('aria-hidden')).toBe('true');
  });

  /**
   * Le « + » NE BOUGE JAMAIS (Hugo, 2026-10-11) : il devenait le chiffre, et le
   * doigt qui revenait ajouter tombait sur un compteur. Une fois l'article
   * pris, un « − » paraît à sa gauche, et la quantité se pose sur la photo.
   */
  it('garde le « + » en place, ajoute un « − » et une pastille de quantité', () => {
    const el = fixture.nativeElement as HTMLElement;
    const gestures: string[] = [];
    fixture.componentInstance.added.subscribe(() => gestures.push('+'));
    fixture.componentInstance.removed.subscribe(() => gestures.push('-'));

    // La place du « − » est réservée dès zéro (Hugo, 2026-11-06) : présente,
    // invisible, désactivée, cachée aux lecteurs d'écran.
    const reserved = el.querySelector<HTMLButtonElement>('.quick.less');
    expect(el.querySelectorAll('.quick')).toHaveLength(2);
    expect(reserved?.classList).toContain('reserved');
    expect(reserved?.disabled).toBe(true);
    expect(reserved?.getAttribute('aria-hidden')).toBe('true');
    reserved?.click();
    expect(gestures).toEqual([]);
    expect(el.querySelector('.count')).toBeNull();

    fixture.componentRef.setInput('quantity', 3);
    fixture.detectChanges();

    const [less, more] = [...el.querySelectorAll<HTMLButtonElement>('.quick')];
    expect(less?.classList).toContain('less');
    expect(less).toBe(reserved);
    expect(less?.classList).not.toContain('reserved');
    expect(less?.disabled).toBe(false);
    expect(less?.getAttribute('aria-hidden')).toBeNull();
    expect(more?.querySelector('fold-icon')).not.toBeNull();
    expect(more?.textContent?.trim()).toBe('');
    expect(el.querySelector('.media .count')?.textContent?.trim()).toBe('3');

    more?.click();
    less?.click();
    expect(gestures).toEqual(['+', '-']);
  });

  /**
   * 🔴 **Un seul arrêt de tabulation par produit** (RGAA 12.8, lot A2) : la
   * photo, le texte et le « + » en faisaient trois, quatre avec le « − », et un
   * rayon de vingt pièces en demandait soixante. Le nom, titre `h3` de la tuile
   * (RGAA 9.1), est le contrôle qui ouvre la fiche ; il ouvre la fiche, où se
   * règle la quantité. Le cœur des favoris est l’autre, et le seul
   * (décidé par Hugo le 2026-11-26).
   */
  it('n’offre que deux arrêts de tabulation : le nom qui ouvre la fiche et le favori', () => {
    const el = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('quantity', 0);
    fixture.detectChanges();
    const opened: string[] = [];
    fixture.componentInstance.opened.subscribe(() => opened.push('fiche'));

    const stops = [...el.querySelectorAll<HTMLElement>('button, a[href], [tabindex]')].filter(
      (node) => node.tabIndex >= 0,
    );
    expect(stops).toHaveLength(2);
    const name = stops.find((node) => node.closest('h3') !== null);
    expect(stops.filter((node) => node.closest('app-favorite-toggle') !== null)).toHaveLength(1);
    expect(name?.textContent?.trim()).toBe(TEST_ITEMS[0]?.name);

    name?.click();
    expect(opened).toEqual(['fiche']);
  });

  /**
   * Au panier, le cœur reste : la pastille de quantité a le haut de la photo,
   * le cœur le bas (Hugo, 2026-11-27).
   */
  it('garde le cœur quand l’article est au panier', () => {
    const el = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('quantity', 2);
    fixture.detectChanges();
    expect(el.querySelector('app-favorite-toggle')).not.toBeNull();
  });

  /**
   * Le best-seller se distingue par sa pastille ; une pièce ordinaire n'en a
   * pas — aucun chiffre de vente n'est servi, aucun n'est affiché.
   */
  it('marque le best-seller, et lui seul, de sa pastille', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.badge')).toBeNull();

    const featured = { ...TEST_ITEMS[0], isFeatured: true, note: 'Tressée aux pralines' };
    fixture.componentRef.setInput('product', featured);
    fixture.detectChanges();

    expect(el.querySelector('.tile.featured')).not.toBeNull();
    expect(el.querySelector('.badge')?.textContent).toContain(FR.product.bestSeller);
    expect(el.querySelector('.note')?.textContent?.trim()).toBe(featured.note);
  });

  /**
   * « Les incontournables » (Hugo, 2026-10-18) : la pastille dit
   * « Incontournable » par défaut, plus « Best-seller ». Le texte reste
   * redéfinissable dans Textes de la boutique (clé `product.bestSeller`).
   */
  it('dit « Incontournable » sur la pastille par défaut', () => {
    const el = fixture.nativeElement as HTMLElement;

    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], isFeatured: true });
    fixture.detectChanges();

    expect(el.querySelector('.badge')?.textContent).toContain('Incontournable');
    expect(el.querySelector('.badge')?.textContent).not.toContain('Best-seller');
  });

  /**
   * Le texte court est sur TOUTES les cartes depuis le 2026-09-24 — il était
   * réservé au best-seller. Sans texte au référentiel, rien : pas de ligne vide.
   */
  it('porte le texte court sur une carte ordinaire, et rien quand il manque', () => {
    const el = fixture.nativeElement as HTMLElement;

    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], note: 'Pur beurre' });
    fixture.detectChanges();
    expect(el.querySelector('.note')?.textContent?.trim()).toBe('Pur beurre');

    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], note: null });
    fixture.detectChanges();
    expect(el.querySelector('.note')).toBeNull();
  });

  /** La limite propre de l'article, en court sur la vignette (Hugo, 2026-10-21). */
  it('dit « Sur commande · 2 jours avant 12 h » quand l’article porte sa limite', () => {
    const el = fixture.nativeElement as HTMLElement;

    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      orderTimeLimit: { daysBefore: 2, time: '12:00' },
    });
    fixture.detectChanges();

    expect(el.querySelector('[data-made-to-order]')?.textContent?.trim()).toBe(
      'Sur commande · 2 jours avant 12\u00a0h',
    );
  });

  it('ne dit rien quand l’article suit la règle générale', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-made-to-order]')).toBeNull();
  });

  describe('sa forme de vitrine', () => {
    const tile = (): Element | null =>
      (fixture.nativeElement as HTMLElement).querySelector('.tile');
    const featuredItem = TEST_ITEMS.find((item) => item.isFeatured);

    it('hors vitrine, le best-seller est celui que le catalogue marque', () => {
      fixture.componentRef.setInput('product', featuredItem);
      fixture.detectChanges();

      expect(tile()?.classList.contains('featured')).toBe(true);
      expect(tile()?.classList.contains('side-left')).toBe(true);
    });

    /** Dans une grille composée, c'est la FORME qui fait le best-seller, plus `isFeatured`. */
    it('en carte 1×1, un article marqué reste une vignette, sans ton', () => {
      fixture.componentRef.setInput('product', featuredItem);
      fixture.componentRef.setInput('shape', 'card');
      fixture.componentRef.setInput('tone', 'dark');
      fixture.detectChanges();

      expect(tile()?.classList.contains('featured')).toBe(false);
      expect(tile()?.classList.contains('tone-dark')).toBe(false);
    });

    it('sur une forme plus grande, tout article prend la mise en page du best-seller', () => {
      fixture.componentRef.setInput('shape', 'block');
      fixture.componentRef.setInput('mediaSide', 'top');
      fixture.componentRef.setInput('tone', 'accent');
      fixture.componentRef.setInput('mediaFit', 'contain');
      fixture.detectChanges();

      const classes = tile()?.classList;
      expect(classes?.contains('featured')).toBe(true);
      expect(classes?.contains('side-top')).toBe(true);
      expect(classes?.contains('tall')).toBe(true);
      expect(classes?.contains('tone-accent')).toBe(true);
      expect(classes?.contains('contain')).toBe(true);
    });
  });

  /**
   * D8 : l'état d'un article réservé à une opération prend la place du « + ».
   * L'ajouter avant l'ouverture ferait un panier que la caisse refuse.
   */
  describe('un article réservé à une opération', () => {
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

    function mountOperation(state: ShopOperationState): void {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [ProductTile],
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      hydrateWith(TestBed.inject(ShopCatalogue), operationCatalogue(state));
      fixture = TestBed.createComponent(ProductTile);
      fixture.componentRef.setInput('product', testOperationItem(state));
      fixture.detectChanges();
    }

    it('annoncée : « Ouvre le 15 nov. », à l’heure de Paris, et pas de « + »', () => {
      mountOperation('announced');

      expect(el().querySelector('fold-badge')?.textContent?.trim()).toBe('Ouvre le 15 nov.');
      expect(el().querySelector('.quick')).toBeNull();
    });

    it('close : « Commandes closes », et pas de « + »', () => {
      mountOperation('closed');

      expect(el().querySelector('fold-badge')?.textContent?.trim()).toBe(FR.shop.operationClosed);
      expect(el().querySelector('.quick')).toBeNull();
    });

    it('ouverte : le « + » comme n’importe quel article', () => {
      mountOperation('open');

      expect(el().querySelector('fold-badge')).toBeNull();
      expect(el().querySelector('.quick')).not.toBeNull();
    });

    it('un article courant n’a ni pastille ni changement', () => {
      expect(el().querySelector('fold-badge')).toBeNull();
      expect(el().querySelector('.quick')).not.toBeNull();
    });
  });

  /** `plan-articles-sur-mesure.md`, L3 : visible, non commandable. */
  describe('un article réservé à un autre compte', () => {
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

    beforeEach(() => {
      fixture.componentRef.setInput('product', LOCKED_ITEM);
      fixture.componentRef.setInput('quantity', 2);
      fixture.detectChanges();
    });

    it('se grise, dit sa raison à la place du « + », sans « − » ni pastille de quantité', () => {
      expect(el().querySelector('.tile')?.classList.contains('locked')).toBe(true);
      expect(el().querySelector('[data-locked-reason]')?.textContent?.trim()).toBe(
        FR.shop.reservedToOtherAccount,
      );
      expect(el().querySelector('.quick')).toBeNull();
      expect(el().querySelector('.count')).toBeNull();
    });

    it('annonce la raison au lecteur d’écran sur le nom, seul arrêt de la tuile', () => {
      const open = el().querySelector('.open');
      const reason = el().querySelector('[data-locked-reason]');
      expect(reason?.id).toBeTruthy();
      expect(open?.getAttribute('aria-describedby')).toBe(reason?.id);
    });

    it('un article commandable n’est ni grisé ni décrit', () => {
      fixture.componentRef.setInput('product', TEST_ITEMS[0]);
      fixture.detectChanges();
      expect(el().querySelector('.tile')?.classList.contains('locked')).toBe(false);
      expect(el().querySelector('.open')?.hasAttribute('aria-describedby')).toBe(false);
    });
  });

  /** L4 (2026-10-10) : la tuile recadre autour du point focal de la vignette. */
  it('pose object-position depuis le point focal, et le centre sans lui', () => {
    const img = (): HTMLImageElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector('img');
    const photo = { url: 'https://media.example/c.jpg', alt: 'Croissant', width: 800, height: 600 };

    fixture.componentRef.setInput('product', {
      ...TEST_ITEMS[0],
      thumbnail: { ...photo, focal: { x: 0.2, y: 0.7 } },
    });
    fixture.detectChanges();
    expect(img()?.style.objectPosition).toBe('20% 70%');

    fixture.componentRef.setInput('product', { ...TEST_ITEMS[0], thumbnail: photo });
    fixture.detectChanges();
    expect(img()?.style.objectPosition).toBe('50% 50%');
  });
});

/** Les allergènes en carte (Hugo, 2026-10-27) : seulement quand la vitrine le règle. */
describe('ProductTile — les allergènes en galerie', () => {
  const ALLERGIC: ShopItemView = {
    ...(TEST_ITEMS[0] as ShopItemView),
    allergens: { state: 'declared', contains: ['Gluten', 'Lait'], mayContain: ['Sésame'] },
  };

  function mount(display: 'sheet' | 'gallery'): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ProductTile] });
    TestBed.inject(ShopAllergenDisplay).served(display);
    const tile = TestBed.createComponent(ProductTile);
    tile.componentRef.setInput('product', ALLERGIC);
    tile.detectChanges();
    return tile.nativeElement as HTMLElement;
  }

  it('ne dit rien des allergènes par défaut — la fiche les donne', () => {
    expect(mount('sheet').querySelector('[data-allergens]')).toBeNull();
  });

  it('dit les allergènes puis les traces, en texte, quand la vitrine les montre en galerie', () => {
    expect(mount('gallery').querySelector('[data-allergens]')?.textContent?.trim()).toBe(
      'Contient : Gluten, Lait · Peut contenir : Sésame',
    );
  });
});

describe('ProductTile — la quantité tapée entre « − » et « + » (Hugo, 2026-11-30)', () => {
  let fixture: ComponentFixture<ProductTile>;
  let set: number[];

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ProductTile] });
    fixture = TestBed.createComponent(ProductTile);
    set = [];
    fixture.componentInstance.quantitySet.subscribe((n) => set.push(n));
  });

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const field = (): HTMLInputElement | null =>
    el().querySelector<HTMLInputElement>('.steps fold-number-input.typed input');

  function type(value: string, leave: 'blur' | 'enter' = 'blur'): void {
    const input = field();
    if (input === null) {
      throw new Error('champ de quantité absent');
    }
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(
      leave === 'blur'
        ? new FocusEvent('focusout', { bubbles: true })
        : new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    fixture.detectChanges();
  }

  function show(product: ShopItemView, quantity: number): void {
    fixture.componentRef.setInput('product', product);
    fixture.componentRef.setInput('quantity', quantity);
    set = [];
    fixture.detectChanges();
  }

  it('est posé entre les deux boutons, nommé par l’article', () => {
    show(TEST_ITEMS[0] as ShopItemView, 3);
    const steps = [...(el().querySelector('.steps')?.children ?? [])].map((c) =>
      c.tagName.toLowerCase(),
    );
    expect(steps).toEqual(['button', 'label', 'fold-number-input', 'button']);
    expect(field()?.value).toBe('3');
    const label = el().querySelector<HTMLLabelElement>('.steps label');
    expect(label?.textContent?.trim()).toBe(
      FR.cart.quantityAria.replace('{name}', TEST_ITEMS[0]?.name ?? ''),
    );
    expect(label?.htmlFor).toBe(field()?.id);
  });

  it('émet la valeur tapée, sur Entrée comme en quittant', () => {
    show(TEST_ITEMS[0] as ShopItemView, 0);
    expect(field()?.value).toBe('');
    type('12', 'enter');
    expect(set).toEqual([12]);
  });

  it('relève une saisie sous le minimum et le montre', () => {
    show({ ...(TEST_ITEMS[0] as ShopItemView), minQuantity: 6 }, 0);
    type('2');
    expect(set).toEqual([6]);
    expect(field()?.value).toBe('6');
  });

  it('vide ou zéro retire la ligne', () => {
    show(TEST_ITEMS[0] as ShopItemView, 4);
    type('');
    expect(set).toEqual([0]);
    // Le panier a répondu, puis l'article est repris : zéro le retire encore.
    show(TEST_ITEMS[0] as ShopItemView, 0);
    show(TEST_ITEMS[0] as ShopItemView, 5);
    type('0');
    expect(set).toEqual([0]);
  });

  it('n’émet rien quand la quantité ne change pas', () => {
    show(TEST_ITEMS[0] as ShopItemView, 4);
    type('4');
    expect(set).toEqual([]);
  });

  it('au poids, ramène les grammes au pas et au minimum, et se nomme en grammes', () => {
    show(
      {
        ...(TEST_ITEMS[0] as ShopItemView),
        saleUnit: 'weight',
        weightStepGrams: 250,
        weightMinGrams: 400,
      },
      0,
    );
    type('100');
    expect(set).toEqual([500]);
    expect(el().querySelector('.steps label')?.textContent?.trim()).toBe(
      FR.cart.weightAria.replace('{name}', TEST_ITEMS[0]?.name ?? ''),
    );
  });
});
