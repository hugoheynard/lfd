import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { StaffSuggestionView } from '@lfd/contracts';
import type { SuggestionView } from '@lfd/shop-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { vi } from 'vitest';

import { ProductAudience } from '../../audience/product-audience.service';
import { SignInDialog } from '../../../login/sign-in-dialog/sign-in-dialog';
import { CartStore } from '../../cart/cart.store';
import { ClientCart } from '../../cart/client-cart.service';
import { fill } from '../../copy/client-copy.service';
import { FR } from '../../copy/fr';
import { matchMediaAt } from '../../mon-compte/account.fixture';
import { ProVisit } from '../../shop/pro-visit.service';
import { formatCents } from '../../format-money';
import {
  hydrateWith,
  LOCKED_ITEM,
  TEST_CATALOGUE,
  TEST_ITEMS,
} from '../../shop/shop-catalogue.fixture';
import { ShopCatalogue } from '../../shop/shop-catalogue.store';
import { PieceRequest } from '../../shop/piece-request.service';
import { shelfPriceLabel, ShopPriceBasis } from '../../shop/shop-price-basis.service';
import { StaffSuggestionCard } from './staff-suggestion-card';

const BAGUETTE = TEST_ITEMS.find((item) => item.sku === 'PAI-001');
if (BAGUETTE === undefined) {
  throw new RangeError('la fixture du catalogue n’a plus de PAI-001');
}

const VIEW: StaffSuggestionView = {
  sku: 'PAI-001',
  item: BAGUETTE,
  reason: { source: 'staff', ruleId: '01jrule', phrase: { fr: 'Avec le pain, la terrine' } },
};

describe('StaffSuggestionCard', () => {
  let fixture: ComponentFixture<StaffSuggestionCard>;
  let recorded: { sku: string; event: string }[];
  let taken: SuggestionView[];
  let opened: SuggestionView[];
  let asked: string[];
  let signedIn: unknown[];
  const showsTtc = signal(true);

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const card = (): HTMLElement | null => root().querySelector('.suggestion');
  const pitch = (): HTMLButtonElement | null => root().querySelector('button.pitch');
  const plus = (): HTMLButtonElement | null => root().querySelector('button.add');

  const proVisit = signal(false);

  function mount(view: SuggestionView, fallbackTitle: string): void {
    TestBed.resetTestingModule();
    localStorage.clear();
    recorded = [];
    taken = [];
    opened = [];
    asked = [];
    signedIn = [];
    TestBed.configureTestingModule({
      imports: [StaffSuggestionCard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ShopPriceBasis, useValue: { showsTtc } },
        {
          provide: ProductAudience,
          useValue: { record: (sku: string, event: string) => recorded.push({ sku, event }) },
        },
        { provide: PieceRequest, useValue: { open: (sku: string) => asked.push(sku) } },
        { provide: ProVisit, useValue: { active: proVisit } },
        {
          provide: FoldPanelHostService,
          useValue: {
            open: (component: unknown, options: { data?: unknown }): { close: () => void } => {
              signedIn.push({ component, data: options.data });
              return { close: (): void => undefined };
            },
          },
        },
      ],
    });
    hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
    fixture = TestBed.createComponent(StaffSuggestionCard);
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('fallbackTitle', fallbackTitle);
    fixture.componentInstance.taken.subscribe((v) => taken.push(v));
    fixture.componentInstance.opened.subscribe((v) => opened.push(v));
    fixture.detectChanges();
  }

  beforeEach(() => {
    showsTtc.set(true);
    proVisit.set(false);
  });

  /** « Un pro non loggé ne doit pas pouvoir commander » (Hugo, 2026-10-19). */
  it('en visite pro, le « + » ouvre la connexion, n’ajoute rien et ne compte rien', () => {
    vi.stubGlobal('matchMedia', matchMediaAt(false));
    proVisit.set(true);
    mount(VIEW, 'Vous aimerez aussi');

    expect(plus()?.getAttribute('aria-label')).toBe(
      fill(FR.shop.addAriaProVisit, { name: BAGUETTE.name }),
    );
    plus()?.click();

    expect(signedIn).toEqual([
      { component: SignInDialog, data: { target: '/mon-compte', email: '' } },
    ]);
    expect(TestBed.inject(CartStore).quantityOf('PAI-001')).toBe(0);
    expect(taken).toEqual([]);
    expect(recorded).toEqual([]);
  });

  it('écrit la phrase du staff, le nom et le prix TTC d’un particulier', () => {
    mount(VIEW, 'Vous aimerez aussi');

    expect(card()?.textContent).toContain('Avec le pain, la terrine');
    expect(card()?.textContent).toContain(BAGUETTE.name);
    expect(card()?.textContent).toContain(`${formatCents(BAGUETTE.unitPriceTtcCents)} TTC`);
  });

  it('sans phrase, le titre par défaut de l’emplacement ; le HT à un pro', () => {
    showsTtc.set(false);
    mount({ ...VIEW, reason: { ...VIEW.reason, phrase: null } }, 'Vous aimerez aussi');

    expect(card()?.textContent).toContain('Vous aimerez aussi');
    expect(card()?.textContent).toContain(
      shelfPriceLabel(BAGUETTE, false, 'HT', FR.product.perKilogram),
    );
  });

  it('R2 : une calculée dit « Souvent pris avec » l’article du panier, jamais le titre du staff', () => {
    mount(
      {
        sku: 'PAI-001',
        item: BAGUETTE,
        reason: { source: 'data', kind: 'bought_with', withSku: 'VIE-001', withName: 'Croissant' },
      },
      'Notre conseil',
    );

    expect(card()?.textContent).toContain('Souvent pris avec Croissant');
    expect(card()?.textContent).not.toContain('Notre conseil');
  });

  it('R1 : un habituel au rythme hebdomadaire dit « Tous les mardis », jamais le titre de la rangée', () => {
    mount(
      {
        sku: 'PAI-001',
        item: BAGUETTE,
        reason: { source: 'data', kind: 'weekly_rhythm', weekday: 'tue' },
      },
      'Vos habituels',
    );

    expect(card()?.textContent).toContain('Tous les mardis');
    expect(card()?.textContent).not.toContain('Vos habituels');
  });

  it('R1 : un habituel fréquent dit combien de fois la société l’a commandé', () => {
    mount(
      {
        sku: 'PAI-001',
        item: BAGUETTE,
        reason: { source: 'data', kind: 'frequent', orderCount: 6 },
      },
      'Vos habituels',
    );

    expect(card()?.textContent).toContain('Commandé 6 fois');
  });

  it('un clic sur la carte ouvre la fiche de l’article, et n’ajoute rien', () => {
    mount(VIEW, 'Vous aimerez aussi');

    pitch()?.click();

    expect(opened).toEqual([VIEW]);
    expect(asked).toEqual(['PAI-001']);
    expect(taken).toEqual([]);
    expect(recorded).toEqual([]);
    expect(TestBed.inject(ClientCart).quantityOf('PAI-001')).toBe(0);
  });

  it('le « + » émet la prise, compte added_to_cart, ajoute une pièce, et n’ouvre rien', () => {
    mount(VIEW, 'Vous aimerez aussi');

    plus()?.click();

    expect(taken).toEqual([VIEW]);
    expect(opened).toEqual([]);
    expect(asked).toEqual([]);
    expect(recorded).toEqual([{ sku: 'PAI-001', event: 'added_to_cart' }]);
    expect(TestBed.inject(ClientCart).quantityOf('PAI-001')).toBe(1);
  });

  it('deux boutons distincts, chacun nommé : la carte par ce qu’elle montre, le « + » par son geste', () => {
    mount(VIEW, 'Vous aimerez aussi');

    expect(pitch()?.contains(plus())).toBe(false);
    expect(pitch()?.textContent).toContain(BAGUETTE.name);
    expect(plus()?.getAttribute('aria-label')).toBe(`Ajouter ${BAGUETTE.name}`);
  });

  /** Un habituel réservé à un autre compte : le client doit voir pourquoi il ne peut plus. */
  it('un habituel verrouillé est grisé, dit sa raison à la place du « + », et n’ajoute rien', () => {
    const locked: SuggestionView = {
      sku: LOCKED_ITEM.sku,
      item: LOCKED_ITEM,
      reason: { source: 'data', kind: 'frequent', orderCount: 3 },
    };
    mount(locked, 'Vos habituels');

    expect(plus()).toBeNull();
    expect(card()?.classList.contains('locked')).toBe(true);
    const reason = root().querySelector('[data-locked-reason]');
    expect(reason?.textContent).toContain(FR.shop.reservedToOtherAccount);
    expect(pitch()?.getAttribute('aria-describedby')).toBe(reason?.id);

    pitch()?.click();
    expect(asked).toEqual([LOCKED_ITEM.sku]);
    expect(taken).toEqual([]);
  });
});
