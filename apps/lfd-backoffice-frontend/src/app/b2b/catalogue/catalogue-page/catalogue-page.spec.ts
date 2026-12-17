import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { provideRouter } from '@angular/router';
import type {
  CatalogScreenItemView,
  CatalogScreenRowsView,
  CatalogScreenView,
  MadeToOrderMarkView,
  PendingReviewView,
  PublishedCatalogView,
  PublishedCellCounts,
  PublishedEntryView,
  PublishedVariantView,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { CataloguePage } from './catalogue-page';
import { CatalogueService, type ShopAudience } from '../catalogue.service';
import { MadeToOrderService } from '../made-to-order.service';
import { type VersionWatch, VersionWatcher } from '../../../shared/version/version-watcher';

/**
 * La vue « Catalogue publié » : les prix du référentiel en lecture (lot D,
 * 2026-10-15 — plus aucun geste de prix), les audiences, le masquage et la
 * validation.
 *
 * On passe par le DOM plutôt que par l'instance : les membres sont `protected`,
 * et c'est le gabarit qui câble les colonnes — que `tsc` ne lit pas.
 */

function item(over: Partial<CatalogScreenItemView> = {}): CatalogScreenItemView {
  return {
    productId: `prd_${over.sku ?? 'VIE-001-1'}`,
    sku: 'VIE-001-1',
    productSku: 'VIE-001',
    name: 'Croissant',
    categoryId: 'fam_morning',
    categoryName: 'Viennoiseries',
    pimPriceMillicents: 170_616,
    vatRatePercent: 5.5,
    // L'étiquette publique, en centimes TTC — 2,25 €, volontairement SANS
    // rapport arithmétique avec le prix pro juste au-dessus : la colonne montre
    // deux prix de deux canaux, et une fixture où l'un se déduirait de l'autre
    // laisserait passer une confusion entre les deux.
    publicTtcCents: 225,
    publicVatRatePercent: 5.5,
    allergens: [],
    allergensIncomplete: false,
    isHidden: false,
    isHiddenPublic: false,
    publicReviewPending: false,
    proReviewPending: false,
    audience: null,
    isFeaturedPro: false,
    isFeaturedPublic: false,
    isCustomRecipe: false,
    orderAccess: 'everyone',
    operationOnly: false,
    decidedAt: null,
    receivedAt: '2026-09-01T08:00:00.000Z',
    ...over,
  };
}

const NO_COUNTS: PublishedCellCounts = {
  inactif: 0,
  en_vente: 0,
  masque: 0,
  pas_vendu: 0,
  en_attente_validation: 0,
  incomplet: 0,
};

/** Une déclinaison EN VENTE aux deux audiences — le cas courant. */
function variantView(over: Partial<PublishedVariantView> = {}): PublishedVariantView {
  return {
    sku: 'VIE-001-1',
    name: 'Croissant',
    onSale: true,
    isDefault: true,
    saleUnit: 'piece',
    gaps: [],
    reviewPending: { pro: false, public: false },
    pro: { state: 'en_vente', htMillicents: 170_616 },
    public: { state: 'en_vente', ttcCents: 225 },
    ...over,
  };
}

function entry(over: Partial<PublishedEntryView> = {}): PublishedEntryView {
  return {
    productId: 'prd_vie_001',
    productSku: 'VIE-001',
    name: 'Croissant',
    categoryId: 'fam_morning',
    categoryPath: ['fam_morning'],
    status: 'active',
    audience: 'both',
    audienceInherited: true,
    familyAudience: 'both',
    variants: [variantView()],
    receivedAt: '2026-09-01T08:00:00.000Z',
    ...over,
  };
}

/**
 * La vue publiée qui va avec des lignes en vente : une fiche par article, son
 * SKU et son nom repris. C'est la forme que le serveur rend pour un catalogue
 * où tout se vend — les cas qui s'en écartent posent `published` eux-mêmes.
 */
function viewOf(items: readonly CatalogScreenItemView[]): PublishedCatalogView {
  return {
    shelves: [
      {
        categoryId: 'fam_morning',
        name: 'Viennoiseries',
        position: 0,
        withdrawn: false,
        pro: { ...NO_COUNTS, en_vente: items.length },
        public: { ...NO_COUNTS, en_vente: items.length },
      },
    ],
    entries: items.map((one) =>
      entry({
        productId: one.productId,
        productSku: one.productSku,
        name: one.name,
        variants: [variantView({ sku: one.sku, name: one.name })],
      }),
    ),
    pendingReview: [],
  };
}

class FakeCatalogue {
  items: readonly CatalogScreenItemView[] = [item()];
  /** `null` = dérivée des lignes en vente (`viewOf`). */
  view: PublishedCatalogView | null = null;

  version = 1;
  screens = 0;
  readonly rowReads: (readonly string[])[] = [];
  madeToOrder: FakeMadeToOrder | null = null;

  async screen(): Promise<CatalogScreenView> {
    this.screens += 1;
    return {
      version: this.version,
      published: this.view ?? viewOf(this.items),
      items: this.items,
      madeToOrder: this.madeToOrder === null ? null : await this.madeToOrder.marks(),
    };
  }
  /** Les fiches qui portent un SKU demandé, et leurs articles. */
  screenRows(skus: readonly string[]): Promise<CatalogScreenRowsView> {
    this.rowReads.push(skus);
    const view = this.view ?? viewOf(this.items);
    const entries = view.entries.filter((one) =>
      one.variants.some((variant) => skus.includes(variant.sku)),
    );
    const products = new Set(entries.map((one) => one.productId));
    return Promise.resolve({
      version: this.version,
      entries,
      items: this.items.filter((one) => products.has(one.productId) || skus.includes(one.sku)),
    });
  }
  /** Ce que la route unique `/masking` a reçu. */
  readonly masking: { sku: string; audience: ShopAudience; hidden: boolean }[] = [];
  setMasking(sku: string, audience: ShopAudience, hidden: boolean): Promise<void> {
    this.masking.push({ sku, audience, hidden });
    return Promise.resolve();
  }

  readonly approvals: { skus: readonly string[]; audiences: readonly ShopAudience[] }[] = [];
  approveReview(skus: readonly string[], audiences: readonly ShopAudience[]): Promise<void> {
    this.approvals.push({ skus, audiences });
    return Promise.resolve();
  }
}

/** Le réglage sur mesure : aucun marqueur, sauf ceux qu'un test pose. */
class FakeMadeToOrder {
  calls = 0;
  marked: readonly MadeToOrderMarkView[] = [];
  marks(): Promise<readonly MadeToOrderMarkView[]> {
    this.calls += 1;
    return Promise.resolve(this.marked);
  }
}

class FakeNotify {
  readonly successes: string[] = [];
  success(message: string): void {
    this.successes.push(message);
  }
  error(): void {}
  refused(): void {}
}

async function render(
  api: FakeCatalogue,
  madeToOrder = new FakeMadeToOrder(),
  can: (permission: string) => boolean = () => true,
  watches: VersionWatch[] = [],
) {
  api.madeToOrder = can('lfc_made_to_order:read') ? madeToOrder : null;
  TestBed.configureTestingModule({
    imports: [CataloguePage],
    providers: [
      provideRouter([]),
      { provide: CatalogueService, useValue: api },
      { provide: MadeToOrderService, useValue: madeToOrder },
      { provide: NotifyService, useValue: new FakeNotify() },
      { provide: PermissionsStore, useValue: { can } },
      { provide: VersionWatcher, useValue: { watch: (spec: VersionWatch) => watches.push(spec) } },
    ],
  });
  const fixture: ComponentFixture<CataloguePage> = TestBed.createComponent(CataloguePage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<CataloguePage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

function button(fixture: ComponentFixture<CataloguePage>, label: string): HTMLButtonElement {
  const found = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
    (candidate) => candidate.getAttribute('aria-label') === label,
  );
  if (found === undefined) {
    throw new Error(`bouton « ${label} » absent de l'écran`);
  }
  return found;
}

/**
 * 🔴 **Plus aucun prix ne se pose ici** (lot D, 2026-10-15) : la plateforme
 * ne décide plus de prix, et la colonne envoie à la fiche du référentiel.
 */
describe('CataloguePage — les prix en lecture', () => {
  it('n’offre aucun geste de prix, ni pro ni public', async () => {
    const fixture = await render(new FakeCatalogue());

    expect(() => button(fixture, 'Poser un prix pro sur Croissant')).toThrow();
    expect(() => button(fixture, 'Poser un prix public sur Croissant')).toThrow();
    expect((fixture.nativeElement as HTMLElement).querySelector('input[type="number"]')).toBeNull();
  });

  it('envoie à la fiche du référentiel pour changer un prix', async () => {
    const fixture = await render(new FakeCatalogue());

    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      '.pim a.link',
    );
    expect(link?.textContent).toContain('Changer dans la fiche');
    expect(link?.getAttribute('href')).toBe('/pim/produits/prd_VIE-001-1');
  });
});

describe('CataloguePage — ce qui ne se vend pas', () => {
  /**
   * Un article sans taux entre au catalogue et n'est achetable par personne :
   * l'écran doit le dire, plutôt que de rendre une liste rassurante.
   */
  it('alerte sur les articles que la boutique ne peut pas vendre', async () => {
    const api = new FakeCatalogue();
    api.items = [item({ vatRatePercent: null })];
    const fixture = await render(api);

    expect(text(fixture)).toContain('ne sont pas vendables');
  });

  /**
   * 🔴 **Régression du déménagement du 2026-09-21.** L'aveu « sans taux » vivait
   * dans la colonne TVA, qui a été retirée. La ligne d'un article invendable est
   * TEINTÉE, et une couleur ne dit jamais rien seule.
   */
  it("garde l'aveu « invendable » SUR LA LIGNE, pas seulement dans l'encart", async () => {
    const api = new FakeCatalogue();
    api.items = [item({ vatRatePercent: null })];
    const fixture = await render(api);

    expect(cell(fixture, '.identity')).toContain('invendable');
  });

  /**
   * C'est l'objet du lot 3 : une fiche INACTIVE paraît, grisée, et ses cellules
   * le disent — elle n'a pas de ligne en vente.
   */
  it('montre une fiche inactive, grisée', async () => {
    const api = new FakeCatalogue();
    api.items = [];
    api.view = {
      ...viewOf([]),
      entries: [
        entry({
          status: 'inactive',
          name: 'Brioche',
          variants: [
            variantView({
              sku: 'VIE-009-1',
              name: 'Brioche',
              onSale: false,
              pro: { state: 'inactif', htMillicents: 150_000 },
              public: { state: 'inactif', ttcCents: 190 },
            }),
          ],
        }),
      ],
    };
    const fixture = await render(api);

    expect(text(fixture)).toContain('Brioche');
    expect(fixture.nativeElement.querySelector('.identity.is-inactive')).not.toBeNull();
    expect(text(fixture)).toContain('inactive');
    expect(text(fixture)).toContain('pas en vente');
  });
});

describe('CataloguePage — la colonne Audience', () => {
  it('dit l’audience et d’où elle vient — famille ou fiche', async () => {
    const api = new FakeCatalogue();
    api.view = {
      ...viewOf(api.items),
      entries: [entry({ audience: 'pro', audienceInherited: false })],
    };
    const fixture = await render(api);

    expect(cell(fixture, '.audience-cell')).toContain('Pros');
    expect(cell(fixture, '.audience-cell')).toContain('fiche');
  });

  it('dit l’audience de la déclinaison quand le fait la porte, sans l’origine de la fiche', async () => {
    const api = new FakeCatalogue();
    api.view = {
      ...viewOf(api.items),
      entries: [
        entry({
          audience: 'both',
          audienceInherited: true,
          variants: [variantView({ audience: 'pro' })],
        }),
      ],
    };
    const fixture = await render(api);

    const audience = cell(fixture, '.audience-cell');
    expect(audience).toContain('Pros');
    expect(audience).not.toContain('et public');
    expect(audience).not.toContain('famille');
  });

  it('ne dit rien de l’origine sur un fait d’avant le lot 3', async () => {
    const api = new FakeCatalogue();
    api.view = { ...viewOf(api.items), entries: [entry({ audienceInherited: null })] };
    const fixture = await render(api);

    const audience = cell(fixture, '.audience-cell');
    expect(audience).toContain('Pros et public');
    expect(audience).not.toContain('famille');
    expect(audience).not.toContain('fiche');
  });
});

describe('CataloguePage — masquer, par la route unique', () => {
  /**
   * 🔴 Le geste coupe la commande pour une audience : il se confirme DANS la
   * cellule, et rien ne part avant.
   */
  it("n'écrit rien tant que la confirmation n'est pas donnée", async () => {
    const api = new FakeCatalogue();
    const fixture = await render(api);

    button(fixture, 'Masquer Croissant aux pros').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.masking).toEqual([]);
    expect(text(fixture)).toContain('boutique PROFESSIONNELLE');
    expect(text(fixture)).toContain('boutique publique n’est pas touchée');
  });

  it('masque aux pros sur `/masking`, audience « pro »', async () => {
    const api = new FakeCatalogue();
    const fixture = await render(api);

    button(fixture, 'Masquer Croissant aux pros').click();
    fixture.detectChanges();
    confirmNamed(fixture, 'Masquer');
    await fixture.whenStable();

    expect(api.masking).toEqual([{ sku: 'VIE-001-1', audience: 'pro', hidden: true }]);
  });

  /**
   * 🔴 **Les deux cellules ne touchent pas la même audience** — sans ce cas,
   * brancher les deux sur la même valeur passerait au vert.
   */
  it('🔴 masque au PUBLIC par la même route, avec l’audience « public »', async () => {
    const api = new FakeCatalogue();
    const fixture = await render(api);

    button(fixture, 'Masquer Croissant au public').click();
    fixture.detectChanges();
    expect(text(fixture)).toContain('boutique PUBLIQUE');
    confirmNamed(fixture, 'Masquer');
    await fixture.whenStable();

    expect(api.masking).toEqual([{ sku: 'VIE-001-1', audience: 'public', hidden: true }]);
  });

  it('réaffiche une cellule masquée', async () => {
    const api = new FakeCatalogue();
    api.view = {
      ...viewOf(api.items),
      entries: [
        entry({ variants: [variantView({ pro: { state: 'masque', htMillicents: 170_616 } })] }),
      ],
    };
    const fixture = await render(api);

    button(fixture, 'Afficher Croissant aux pros').click();
    fixture.detectChanges();
    expect(text(fixture)).toContain('revient dans la boutique PROFESSIONNELLE');
    confirmNamed(fixture, 'Afficher');
    await fixture.whenStable();

    expect(api.masking).toEqual([{ sku: 'VIE-001-1', audience: 'pro', hidden: false }]);
  });
});

describe('CataloguePage — le filtre', () => {
  function mixed(api: FakeCatalogue): void {
    api.items = [];
    api.view = {
      ...viewOf([]),
      entries: [
        entry({
          name: 'Croissant',
          variants: [variantView({ sku: 'A-1', name: 'Croissant' })],
        }),
        entry({
          productId: 'prd_b',
          name: 'Pain',
          variants: [
            variantView({
              sku: 'B-1',
              name: 'Pain',
              pro: { state: 'pas_vendu', htMillicents: null },
              public: { state: 'masque', ttcCents: 300 },
            }),
          ],
        }),
        entry({
          productId: 'prd_c',
          name: 'Chausson',
          variants: [
            variantView({
              sku: 'C-1',
              name: 'Chausson',
              pro: { state: 'en_vente', htMillicents: 100_000 },
              public: { state: 'en_attente_validation', ttcCents: 150 },
            }),
          ],
        }),
        entry({
          productId: 'prd_d',
          name: 'Brioche',
          status: 'inactive',
          variants: [
            variantView({
              sku: 'D-1',
              name: 'Brioche',
              pro: { state: 'inactif', htMillicents: null },
              public: { state: 'inactif', ttcCents: null },
            }),
          ],
        }),
      ],
    };
  }

  it('compte ce que chaque lecture montrerait', async () => {
    const api = new FakeCatalogue();
    mixed(api);
    const shown = text(await render(api));

    expect(shown).toContain('Tout (4)');
    expect(shown).toContain('Vu des pros (2)');
    expect(shown).toContain('Vu du public (1)');
    expect(shown).toContain('Masqué (1)');
    expect(shown).toContain('En attente (1)');
    expect(shown).toContain('Inactif (1)');
  });

  it('« vu du public » ne garde que ce que le public voit vraiment', async () => {
    const api = new FakeCatalogue();
    mixed(api);
    const fixture = await render(api);

    // Le filtre par sa méthode : `fold-view-toggle` rend des boutons dont le
    // libellé porte le compte, et c'est la règle qu'on éprouve, pas le clic.
    fixture.componentInstance['selectFilter']('public');
    fixture.detectChanges();

    const names = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.identity .name'),
    ].map((node) => node.textContent?.trim());
    expect(names).toEqual(['Croissant']);
  });
});

describe('CataloguePage — les états de cellule', () => {
  function single(variant: PublishedVariantView, status: PublishedEntryView['status'] = 'active') {
    const api = new FakeCatalogue();
    api.items = [];
    api.view = { ...viewOf([]), entries: [entry({ status, variants: [variant] })] };
    return api;
  }

  it('« pas vendu » : une lecture, avec un lien vers la fiche, sans interrupteur', async () => {
    const fixture = await render(
      single(variantView({ pro: { state: 'pas_vendu', htMillicents: null } })),
    );

    expect(text(fixture)).toContain('pas vendu aux pros');
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'app-published-cell a',
    );
    expect(link?.getAttribute('href')).toBe('/pim/produits/prd_vie_001');
    expect(() => button(fixture, 'Masquer Croissant aux pros')).toThrow();
  });

  it('« incomplet » : dit ce qui manque, en mots', async () => {
    const fixture = await render(
      single(
        variantView({
          gaps: ['price', 'vat:b2b'],
          pro: { state: 'incomplet', htMillicents: null },
          public: { state: 'incomplet', ttcCents: null },
        }),
      ),
    );

    expect(text(fixture)).toContain('manque : prix, taux de TVA B2B');
    expect(() => button(fixture, 'Masquer Croissant au public')).toThrow();
  });

  it('« en attente » : la cellule le dit, sans interrupteur', async () => {
    const fixture = await render(
      single(variantView({ public: { state: 'en_attente_validation', ttcCents: 225 } })),
    );

    expect(text(fixture)).toContain('en attente de validation');
    expect(() => button(fixture, 'Masquer Croissant au public')).toThrow();
  });

  it('« en vente » : le prix servi, avec son unité', async () => {
    const fixture = await render(single(variantView()));

    const cells = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('app-published-cell'),
    ].map((node) => (node.textContent ?? '').replace(/\s/gu, ' '));
    expect(cells[0]).toContain('1,70616 € HT');
    expect(cells[1]).toContain('2,25 € TTC');
  });
});

describe('CataloguePage — la validation des arrivées', () => {
  function pendingOf(over: Partial<PendingReviewView> = {}): PendingReviewView {
    return {
      sku: 'VIE-001-1',
      productId: 'prd_vie_001',
      productSku: 'VIE-001',
      name: 'Croissant',
      categoryId: 'fam_morning',
      audiences: ['pro', 'public'],
      receivedAt: '2026-09-01T08:00:00.000Z',
      ...over,
    };
  }

  const WAITING = { state: 'en_attente_validation' } as const;

  /**
   * Deux arrivées : le croissant attend les deux audiences, le pain au
   * chocolat la seule boutique — les cellules et la liste disent la même chose.
   */
  function arrivals(): FakeCatalogue {
    const api = new FakeCatalogue();
    api.items = [
      item(),
      item({ sku: 'VIE-002-1', productSku: 'VIE-002', name: 'Pain au chocolat' }),
    ];
    const base = viewOf(api.items);
    api.view = {
      ...base,
      entries: [
        entry({
          variants: [
            variantView({
              pro: { ...WAITING, htMillicents: 170_616 },
              public: { ...WAITING, ttcCents: 225 },
            }),
          ],
        }),
        entry({
          productId: 'prd_vie_002',
          productSku: 'VIE-002',
          name: 'Pain au chocolat',
          variants: [
            variantView({
              sku: 'VIE-002-1',
              name: 'Pain au chocolat',
              public: { ...WAITING, ttcCents: 225 },
            }),
          ],
        }),
      ],
      pendingReview: [
        pendingOf(),
        pendingOf({ sku: 'VIE-002-1', name: 'Pain au chocolat', audiences: ['public'] }),
      ],
    };
    return api;
  }

  function byText(fixture: ComponentFixture<CataloguePage>, label: string): HTMLButtonElement {
    const found = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (found === undefined) {
      throw new Error(`bouton « ${label} » absent de l'écran`);
    }
    return found;
  }

  it('ne montre ni encart ni note quand rien n’attend', async () => {
    const fixture = await render(new FakeCatalogue());
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-review-callout')).toBeNull();
    expect(host.querySelector('app-review-row-note')).toBeNull();
  });

  it('l’encart garde le compte, sans lister les articles', async () => {
    const fixture = await render(arrivals());
    const callout = (fixture.nativeElement as HTMLElement).querySelector('app-review-callout');

    expect(text(fixture)).toContain('2 nouveaux articles attendent votre validation');
    expect(callout?.textContent).not.toContain('Pain au chocolat');
  });

  it('une seule audience attendue : un seul bouton, qui la nomme', async () => {
    const api = arrivals();
    const fixture = await render(api);

    expect(() => button(fixture, 'Valider pour les pros : Pain au chocolat')).toThrow();
    button(fixture, 'Valider pour la boutique : Pain au chocolat').click();
    await fixture.whenStable();

    expect(api.approvals).toEqual([{ skus: ['VIE-002-1'], audiences: ['public'] }]);
  });

  it('deux audiences attendues : « Valider » lève les deux', async () => {
    const api = arrivals();
    const fixture = await render(api);

    button(fixture, 'Valider pour les pros et la boutique : Croissant').click();
    await fixture.whenStable();

    expect(api.approvals).toEqual([{ skus: ['VIE-001-1'], audiences: ['pro', 'public'] }]);
  });

  it('deux audiences attendues : le choix secondaire n’en valide qu’une', async () => {
    const api = arrivals();
    const fixture = await render(api);

    byText(fixture, 'Une seule…').click();
    fixture.detectChanges();
    await fixture.whenStable();
    byText(fixture, 'Seulement les pros').click();
    await fixture.whenStable();

    expect(api.approvals).toEqual([{ skus: ['VIE-001-1'], audiences: ['pro'] }]);
  });

  it('« Voir les articles en attente » active le filtre « En attente »', async () => {
    const api = arrivals();
    api.items = [...api.items, item({ sku: 'VIE-003-1', productSku: 'VIE-003', name: 'Brioche' })];
    api.view = {
      ...(api.view ?? viewOf(api.items)),
      entries: [
        ...(api.view?.entries ?? []),
        entry({
          productId: 'prd_vie_003',
          productSku: 'VIE-003',
          name: 'Brioche',
          variants: [variantView({ sku: 'VIE-003-1', name: 'Brioche' })],
        }),
      ],
    };
    const fixture = await render(api);
    expect(text(fixture)).toContain('Brioche');

    byText(fixture, 'Voir les articles en attente').click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(text(fixture)).not.toContain('Brioche');
    expect(text(fixture)).toContain('Pain au chocolat');
  });

  it('« Tout valider » envoie toute la liste, pour les deux audiences', async () => {
    const api = arrivals();
    const fixture = await render(api);

    byText(fixture, 'Tout valider').click();
    await fixture.whenStable();

    expect(api.approvals).toEqual([
      { skus: ['VIE-001-1', 'VIE-002-1'], audiences: ['pro', 'public'] },
    ]);
  });
});

/** Le bouton de confirmation de `fold-inline-confirm`, nommé par son libellé. */
function confirmNamed(fixture: ComponentFixture<CataloguePage>, label: string): void {
  const found = [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll('fold-inline-confirm button'),
    // Les déclencheurs portent un `aria-label` qui nomme l'article ; le bouton
    // de confirmation, non. Sans ce tri, « Masquer » trouverait le déclencheur
    // de la PREMIÈRE cellule — celle des pros — quel que soit le geste ouvert.
  ].find(
    (candidate) => candidate.textContent?.trim() === label && !candidate.hasAttribute('aria-label'),
  );
  if (found === undefined) {
    throw new Error(`confirmation « ${label} » absente`);
  }
  found.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

/**
 * **La colonne du référentiel porte DEUX prix**, et deux unités (Hugo,
 * 2026-09-21).
 *
 * 🔴 Ce que ces cas tiennent et qu'aucun autre ne peut tenir : les mots « HT »
 * et « TTC » sont à l'écran. Un HT pro et un TTC public l'un sous l'autre, sans
 * leur unité, se lisent comme deux versions du même prix — et l'écart entre eux
 * passe pour une remise. C'est une confusion sur de l'argent.
 */
describe('CataloguePage — les deux prix du référentiel', () => {
  it('montre le pro en HT et le public en TTC, chacun avec son unité', async () => {
    const api = new FakeCatalogue();
    const fixture = await render(api);

    const pim = cell(fixture, '.pim');
    // ⚠️ **Les deux précisions diffèrent, et c'est juste.** Le pro est un HT
    // DÉRIVÉ : il porte ses millicentimes jusqu'au bout (`1,70616 €`), parce
    // que les tronquer ici donnerait un prix que la caisse ne facture pas. Le
    // public est l'étiquette TTC qu'un humain a tapée — elle n'a que des
    // centimes à montrer. Une colonne qui les arrondirait pareil effacerait
    // précisément la différence que cette colonne existe pour dire.
    expect(pim).toContain('1,70616 € HT');
    expect(pim).toContain('2,25 € TTC');
  });

  /**
   * Un article sans étiquette publique n'est pas un article à zéro euro : c'est
   * un article que la vitrine publique ÉCARTE. Un tiret le dirait comme une
   * absence de donnée ; le mot dit une conséquence.
   */
  it('dit « non poussé » plutôt que rien quand le référentiel n’a pas d’étiquette', async () => {
    const api = new FakeCatalogue();
    api.items = [item({ publicTtcCents: null, publicVatRatePercent: null })];
    const fixture = await render(api);

    const pim = cell(fixture, '.pim');
    expect(pim).toContain('non poussé');
    expect(pim).not.toContain('TTC');
  });
});

/**
 * Le texte de la première cellule qui porte cette classe, **espaces
 * normalisés**.
 *
 * ⚠️ `Intl.NumberFormat` en français sépare le montant de son symbole par une
 * **fine insécable** (U+202F), pas par une espace. Une assertion écrite au
 * clavier ne peut donc pas correspondre, et le test échoue sur une différence
 * invisible à la lecture. Normaliser ici vaut mieux que de découper l'attente
 * en morceaux : « 1,70616 » et « HT » présents séparément ne diraient pas
 * qu'ils sont sur la MÊME ligne.
 */
function cell(fixture: ComponentFixture<CataloguePage>, selector: string): string {
  const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`cellule « ${selector} » absente de la ligne`);
  }
  return (found.textContent ?? '').replace(/\s/gu, ' ');
}

/**
 * **L'étiquette publique, et le nombre qu'elle ajoute.**
 *
 * 🔴 Ce que ces cas tiennent et qui n'existe nulle part ailleurs : l'écart
 * entre l'étiquette et le prix ENCAISSÉ est écrit à l'écran. C'est la
 * contrepartie de la décision d'ancre — on assume qu'un TTC puisse revenir un
 * centime plus haut, donc on le dit.
 */
describe('CataloguePage — le prix public encaissé', () => {
  /**
   * 🔴 **Le nombre qui dit la vérité sur l'arrondi.** 2,25 € TTC à 5,5 % font
   * 213 270 millicentimes hors taxe, qui refacturés rendent 2,25 € : les deux
   * coïncident, donc la ligne ne s'affiche pas. Répéter le même montant
   * apprendrait à ne plus le lire.
   */
  it("ne répète pas l'encaissé quand il vaut l'étiquette", async () => {
    const api = new FakeCatalogue();
    const fixture = await render(api);

    expect(text(fixture)).not.toContain('encaissé');
  });

  /**
   * 🔴 **Le centime de trop a disparu** (plan du centime, lot C3, 2026-10-27) :
   * 1,05 € à 5,5 % revenait à 1,06 € quand le TTC se refacturait depuis le HT.
   * Un particulier paie désormais la somme des étiquettes, et l'aperçu du rayon
   * rend la chaîne publique : plus d'écart, donc plus de ligne « encaissé ».
   */
  it('🔴 n’annonce plus d’encaissé là où l’aller-retour ajoutait un centime', async () => {
    const api = new FakeCatalogue();
    api.items = [item({ publicTtcCents: 105, publicVatRatePercent: 5.5 })];
    const fixture = await render(api);

    expect(text(fixture)).not.toContain('encaissé');
    expect(text(fixture)).not.toContain('1,06');
  });
});

describe('le sur mesure (R3-2)', () => {
  const badgesOf = (fixture: Awaited<ReturnType<typeof render>>): string[] =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('fold-badge')].map((badge) =>
      badge.textContent.trim(),
    );

  it('un article sur mesure réservé dit à combien de comptes', async () => {
    const api = new FakeCatalogue();
    api.items = [item({ isCustomRecipe: true })];
    const madeToOrder = new FakeMadeToOrder();
    madeToOrder.marked = [
      { sku: 'VIE-001-1', isCustomRecipe: true, reservedVisibility: 'hidden', reservationCount: 2 },
    ];

    const fixture = await render(api, madeToOrder);

    expect(badgesOf(fixture)).toContain('Certains clients · réservé à 2 comptes');
    expect(text(fixture)).toContain('Choisir les clients…');
  });

  it('un article sur mesure sans réservation est « à attribuer », et dit sa validation pro', async () => {
    const api = new FakeCatalogue();
    api.items = [item({ isCustomRecipe: true, proReviewPending: true })];

    const fixture = await render(api, new FakeMadeToOrder());

    expect(badgesOf(fixture)).toContain(
      'Certains clients · aucun compte choisi · validation pro en attente',
    );
  });

  it('un article courant : ni badge, ni « Choisir les clients… »', async () => {
    const fixture = await render(new FakeCatalogue());

    expect(badgesOf(fixture).some((badge) => badge.startsWith('Certains clients'))).toBe(false);
    expect(text(fixture)).not.toContain('Choisir les clients…');
    expect(text(fixture)).not.toContain('Sur mesure…');
  });

  /** Le sur mesure a son droit à part de `lfc_catalog` (Hugo, 2026-10-30). */
  it('sans `lfc_made_to_order:read`, ni geste ni marqueurs demandés — le catalogue s’ouvre', async () => {
    const madeToOrder = new FakeMadeToOrder();
    const fixture = await render(
      new FakeCatalogue(),
      madeToOrder,
      (permission) => permission !== 'lfc_made_to_order:read',
    );

    expect(madeToOrder.calls).toBe(0);
    expect(text(fixture)).not.toContain('Choisir les clients…');
    expect(text(fixture)).toContain('Croissant');
  });
});

/**
 * **L'écran lit le store** (`le-cache-du-back-office.md`, § 4.2–4.4) :
 * une lecture à l'ouverture, les lignes seules après un geste, et le numéro
 * de la copie confié au veilleur.
 */
describe('CataloguePage — la copie et ses relectures', () => {
  it('s’ouvre sur une seule lecture de l’écran', async () => {
    const api = new FakeCatalogue();
    await render(api);

    expect(api.screens).toBe(1);
    expect(api.rowReads).toEqual([]);
  });

  it('après un masquage, relit la seule ligne touchée, pas l’écran', async () => {
    const api = new FakeCatalogue();
    const fixture = await render(api);

    button(fixture, 'Masquer Croissant aux pros').click();
    fixture.detectChanges();
    api.view = {
      ...viewOf(api.items),
      entries: [
        entry({
          productId: 'prd_VIE-001-1',
          variants: [variantView({ pro: { state: 'masque', htMillicents: 170_616 } })],
        }),
      ],
    };
    confirmNamed(fixture, 'Masquer');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.rowReads).toEqual([['VIE-001-1']]);
    expect(api.screens).toBe(1);
    expect(button(fixture, 'Afficher Croissant aux pros')).toBeTruthy();
  });

  it('après une validation, relit les lignes validées', async () => {
    const api = new FakeCatalogue();
    api.items = [item({ proReviewPending: true })];
    api.view = {
      ...viewOf(api.items),
      entries: [
        entry({
          productId: 'prd_VIE-001-1',
          variants: [
            variantView({ pro: { state: 'en_attente_validation', htMillicents: 170_616 } }),
          ],
        }),
      ],
      pendingReview: [
        {
          sku: 'VIE-001-1',
          productId: 'prd_VIE-001-1',
          productSku: 'VIE-001',
          name: 'Croissant',
          categoryId: 'fam_morning',
          audiences: ['pro'],
          receivedAt: '2026-09-01T08:00:00.000Z',
        },
      ],
    };
    const fixture = await render(api);
    expect(fixture.nativeElement.querySelector('app-review-callout')).not.toBeNull();

    api.items = [item()];
    api.view = null;
    const validate = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim().startsWith('Valider'),
    );
    validate?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.rowReads).toEqual([['VIE-001-1']]);
    expect(fixture.nativeElement.querySelector('app-review-callout')).toBeNull();
  });

  it('confie au veilleur le sujet `catalog-admin` et le numéro de sa copie', async () => {
    const api = new FakeCatalogue();
    api.version = 7;
    const watches: VersionWatch[] = [];
    await render(api, new FakeMadeToOrder(), () => true, watches);

    const [watch] = watches;
    const subjects = typeof watch?.subjects === 'function' ? watch.subjects() : watch?.subjects;
    expect(subjects).toEqual(['catalog-admin']);
    expect(watch?.held?.('catalog-admin')).toBe(7);
  });
});
