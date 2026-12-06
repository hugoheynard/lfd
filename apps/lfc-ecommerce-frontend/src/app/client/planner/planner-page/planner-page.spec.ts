import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ShopItemView } from '@lfd/contracts';
import type { PlannerView } from '@lfd/shop-contracts';

import { plannerCopy } from '../../copy/screens/planner.copy';
import { OrderContextStore, type ServiceChoice } from '../../order-context.store';
import { ShopCatalogue } from '../../shop/shop-catalogue.store';
import { ClientPlanner } from '../client-planner.service';
import { By } from '@angular/platform-browser';
import {
  FoldButtonIconComponent,
  FoldComboboxComponent,
  FoldDateComponent,
  FoldDropdownComponent,
  FoldPanelHostService,
  FoldPopoverComponent,
} from 'fold-ng';
import { afterEach, vi } from 'vitest';

import { ServicePoints } from '../../shop/pickup-points.store';
import { PlannerOrderDialog } from '../planner-order-dialog/planner-order-dialog';
import { lineCheck, plannedColumn, plannerView, PLANNER_DAY } from '../planner.fixture';
import { PlannerPage } from './planner-page';

const COPY = plannerCopy('fr');
const SLOT = { start: '07:00', end: '09:00' };
const ITEMS: Readonly<Record<string, Partial<ShopItemView>>> = {
  'VIE-001': { sku: 'VIE-001', name: 'Croissant' },
  'PAI-001': { sku: 'PAI-001', name: 'Baguette' },
};
const PICKUP: ServiceChoice = {
  mode: 'pickup',
  pickupAddressId: 'pt_labo',
  place: 'Le Labo',
  at: 'au Labo',
  address: '',
  slot: '7 h – 9 h',
  window: SLOT,
  date: PLANNER_DAY,
};

let fixture: ComponentFixture<PlannerPage>;
let reads: number;
const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

async function render(
  answer: () => Promise<PlannerView>,
  choice: ServiceChoice | null = PICKUP,
): Promise<void> {
  reads = 0;
  // `dialogSide()` lit la largeur au clic ; jsdom n'a pas `matchMedia`.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlannerPage],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ClientPlanner,
        useValue: {
          read: () => {
            reads += 1;
            return answer();
          },
          quote: () => Promise.resolve(8420),
        },
      },
      {
        provide: ShopCatalogue,
        useValue: {
          itemOf: (sku: string) => ITEMS[sku] ?? null,
          items: signal(Object.values(ITEMS)),
          hydrate: () => Promise.resolve(),
        },
      },
      { provide: OrderContextStore, useValue: { choice: signal(choice) } },
      {
        provide: ServicePoints,
        useValue: {
          pickups: signal([{ id: 'pt_labo', label: 'Le Labo' }]),
          hydrate: () => Promise.resolve(),
        },
      },
    ],
  });
  fixture = TestBed.createComponent(PlannerPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('PlannerPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('attend la grille par un chargement fold', async () => {
    await render(() => new Promise<PlannerView>(() => undefined));

    expect(el().querySelector('fold-loading')).not.toBeNull();
  });

  it('un échec de lecture se dit, et Réessayer relit', async () => {
    await render(() => Promise.reject(new Error('réseau')));

    expect(el().querySelector('[data-planner-failed]')).not.toBeNull();
    el().querySelector<HTMLButtonElement>('[data-planner-failed] button')?.click();
    expect(reads).toBe(2);
  });

  it('montre l’acheminement, les favoris à gauche et la case enregistrée', async () => {
    await render(() => Promise.resolve(plannerView()));

    expect(el().querySelector('[data-planner-card-heading]')?.textContent).toContain(
      'Retrait · Le Labo',
    );
    expect(el().querySelector('[data-planner-no-routing]')).toBeNull();
    expect(el().querySelector('[data-planner-favorite="VIE-001"]')?.textContent).toContain(
      'Croissant',
    );
    expect(el().querySelector('[data-planner-line="VIE-001"]')).not.toBeNull();
    expect(el().querySelectorAll('app-planner-cell')).toHaveLength(1);
  });

  it('le bouton « Ajouter des articles » ouvre la boutique sur l’onglet Favoris', async () => {
    await render(() => Promise.resolve(plannerView()));

    const link = el().querySelector('[data-planner-add-items]');
    expect(link?.getAttribute('href')).toBe('/boutique?rayon=vitrine:favorites');
  });

  it('« Ajouter un jour » ajoute CE jour seul, sans les jours d’avant, et pas deux fois', async () => {
    await render(() => Promise.resolve(plannerView()));
    const picker = (): FoldDateComponent =>
      fixture.debugElement.query(By.css('fold-date[data-planner-add-day]'))
        .componentInstance as FoldDateComponent;

    // Mardi affiché ; on choisit jeudi, sans mercredi.
    picker().value.set('2031-03-06');
    fixture.detectChanges();
    picker().value.set('2031-03-06');
    picker().value.set('2031-04-30');
    fixture.detectChanges();

    const heads = [...el().querySelectorAll('.day-head')].map((h) => h.textContent?.trim());
    expect(heads).toHaveLength(2);
    expect(el().querySelectorAll('[data-planner-day]')).toHaveLength(2);
    expect(el().querySelector('[data-planner-day="2031-03-05"]')).toBeNull();
    expect(el().querySelector('[data-planner-day="2031-03-06"]')).not.toBeNull();
  });

  it('l’horizon atteint, « Ajouter un jour » est éteint et dit pourquoi', async () => {
    // La page part de demain : un horizon à aujourd'hui ne laisse aucun jour.
    const today = new Date().toISOString().slice(0, 10);
    await render(() => Promise.resolve(plannerView({ lastPlannableDay: today })));

    const picker = fixture.debugElement.query(By.css('fold-date[data-planner-add-day]'))
      .componentInstance as FoldDateComponent;
    expect(picker.disabled()).toBe(true);
    expect(picker.hint()).toContain(COPY.allDaysShown.split('{day}')[0] ?? '');
  });

  it('pendant le glisser d’un favori, le jour où il ne passe pas est grisé avec la phrase', async () => {
    await render(() =>
      Promise.resolve(
        plannerView({
          checks: [
            lineCheck({
              sku: 'PAI-001',
              day: PLANNER_DAY,
              quantityIndependent: true,
              blocking: { cause: 'day_closed', reason: 'Pas de baguette le mardi.' },
            }),
          ],
        }),
      ),
    );

    // Au repos, le favori le dit déjà.
    expect(
      el().querySelector('[data-planner-favorite="PAI-001"] [data-planner-not-orderable]'),
    ).not.toBeNull();

    el()
      .querySelector('[data-planner-favorite="PAI-001"]')
      // Un glisser sans transfert : jsdom n'en fabrique pas, le navigateur si.
      ?.dispatchEvent(Object.assign(new Event('dragstart'), { dataTransfer: null }));
    fixture.detectChanges();

    expect(el().querySelector('[data-planner-drop-refusal]')?.textContent).toContain(
      'Pas de baguette le mardi.',
    );
  });

  it('sans choix de la boutique, la commande vide invite à choisir le mode et l’heure, sans bandeau', async () => {
    await render(() => Promise.resolve(plannerView({ days: [] })), null);

    expect(el().querySelector('[data-planner-no-routing]')).toBeNull();
    expect(el().querySelector('[data-planner-card-heading]')?.textContent).toContain(
      COPY.chooseRouting,
    );
    expect(el().querySelector('[data-planner-change]')?.textContent).toContain(COPY.choose);
  });

  it('« ＋ Une commande » ajoute une carte au jour', async () => {
    await render(() => Promise.resolve(plannerView()));

    el().querySelector<HTMLButtonElement>('[data-planner-add-order]')?.click();
    fixture.detectChanges();

    expect(el().querySelectorAll('[data-planner-day] app-planner-cell')).toHaveLength(2);
  });

  it('une commande sans mode ni heure accepte le dépôt, et ne le dit qu’une fois remplie', async () => {
    await render(() => Promise.resolve(plannerView({ days: [] })), null);
    const card = (): Element | null => el().querySelector('[data-planner-day] app-planner-cell');

    expect(card()?.querySelector('[data-planner-not-saved]')).toBeNull();

    el()
      .querySelector('[data-planner-favorite="PAI-001"]')
      ?.dispatchEvent(Object.assign(new Event('dragstart'), { dataTransfer: null }));
    fixture.detectChanges();
    expect(el().querySelector('[data-planner-drop-refusal]')).toBeNull();

    card()?.querySelector('fold-card')?.dispatchEvent(new Event('drop'));
    fixture.detectChanges();

    expect(card()?.querySelector('[data-planner-line="PAI-001"]')).not.toBeNull();
    expect(card()?.querySelector('[data-planner-not-saved]')?.textContent).toContain(
      COPY.chooseBeforeUnknown,
    );
  });

  it('« Changer » ouvre le dialogue de CETTE commande, dans la page', async () => {
    await render(() => Promise.resolve(plannerView()));

    el().querySelector<HTMLButtonElement>('[data-planner-change] button')?.click();
    const [panel] = TestBed.inject(FoldPanelHostService).panels();

    expect(panel?.kind === 'component' ? panel.component : null).toBe(PlannerOrderDialog);
    expect(panel?.kind === 'component' ? panel.data : null).toMatchObject({
      day: PLANNER_DAY,
      window: SLOT,
      routing: { method: 'pickup', deliveryAddress: null, pickupAddressId: 'pt_labo' },
      taken: [],
    });
  });

  it('après « Copier », les autres commandes montrent « Coller » en bouton plein ; Échap annule', async () => {
    await render(() => Promise.resolve(plannerView()));
    el().querySelector<HTMLButtonElement>('[data-planner-add-order]')?.click();
    fixture.detectChanges();

    el().querySelector<HTMLButtonElement>('[data-planner-copy] button')?.click();
    fixture.detectChanges();

    const paste = el().querySelectorAll('[data-planner-paste]');
    expect(paste).toHaveLength(1);
    expect(paste[0]?.getAttribute('emphasis')).toBe('solid');
    expect(el().querySelector('[data-planner-clipboard]')?.textContent).toContain(COPY.copied);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el().querySelector('[data-planner-paste]')).toBeNull();
  });

  it('une commande déjà passée n’offre pas la suppression dans son dialogue', async () => {
    await render(() =>
      Promise.resolve(
        plannerView({
          days: [{ day: PLANNER_DAY, columns: [plannedColumn({ status: 'placed' })] }],
        }),
      ),
    );
    // Une commande passée n'a pas de « Changer » ; on ouvre celle ajoutée, puis on compare.
    expect(el().querySelector('[data-planner-cell] [data-planner-change]')).toBeNull();

    el().querySelector<HTMLButtonElement>('[data-planner-add-order]')?.click();
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('[data-planner-change] button')?.click();
    const [panel] = TestBed.inject(FoldPanelHostService).panels();
    const data = panel?.kind === 'component' ? (panel.data as { remove: unknown }) : null;
    expect(typeof data?.remove).toBe('function');
  });

  it('un jour passé se consulte : ni carte vide d’office, ni « ＋ Une commande »', async () => {
    const dayAt = (n: number): string =>
      new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const past = dayAt(-2);
    const coming = dayAt(2);
    await render(() =>
      Promise.resolve(
        plannerView({ from: past, to: dayAt(4), shownDays: [past, coming], days: [] }),
      ),
    );

    const pastDay = el().querySelector(`[data-planner-day="${past}"]`);
    expect(pastDay?.querySelector('h3.day-head')).not.toBeNull();
    expect(pastDay?.querySelector('app-planner-cell')).toBeNull();
    expect(pastDay?.querySelector('[data-planner-add-order]')).toBeNull();
    expect(
      el().querySelector(`[data-planner-day="${coming}"] [data-planner-add-order]`),
    ).not.toBeNull();
  });

  it('le bandeau de bêta est toujours en tête, avec l’adresse du service commercial si elle est connue', async () => {
    await render(() => new Promise<PlannerView>(() => undefined));

    const beta = el().querySelector('[data-planner-beta]');
    expect(beta?.textContent).toContain(COPY.beta);
    const mail = beta?.querySelector('a');
    expect(mail === null || mail?.getAttribute('href')?.startsWith('mailto:')).toBe(true);
  });

  it('une commande directe se montre dans sa pile, en lecture seule, copiable, avec son lien', async () => {
    await render(() =>
      Promise.resolve(
        plannerView({
          directOrders: [
            {
              origin: 'direct',
              id: 'ord_7',
              orderNumber: 'LFC-7',
              day: PLANNER_DAY,
              routing: {
                method: 'pickup',
                deliveryAddress: null,
                pickupAddressId: 'pt_labo',
                window: { start: '11:00', end: '12:00' },
              },
              lines: [{ sku: 'PAI-001', quantity: 4 }],
              status: 'confirmed',
            },
          ],
        }),
      ),
    );

    const direct = [...el().querySelectorAll('app-planner-cell')].find((card) =>
      card.querySelector('[data-planner-origin]')?.textContent?.includes(COPY.originDirect),
    );
    expect(direct?.querySelector('[data-planner-view-order]')?.getAttribute('href')).toBe(
      '/mes-commandes/ord_7',
    );
    expect(direct?.querySelector('[data-planner-copy]')).not.toBeNull();
    expect(direct?.querySelector('[data-planner-change]')).toBeNull();
    expect(el().querySelector('[data-planner-origin]')?.textContent).toContain(COPY.originPlanned);
  });

  it('commandes de la boutique illisibles : un callout partiel, la grille reste', async () => {
    await render(() => Promise.resolve(plannerView({ directOrdersUnavailable: true })));

    expect(el().querySelector('[data-planner-direct-unavailable]')?.textContent).toContain(
      COPY.directUnavailable,
    );
    expect(el().querySelector('app-planner-cell')).not.toBeNull();
  });

  it('« 7 jours suivants » s’éteint au-delà du dernier jour planifiable ; « précédents » relit', async () => {
    await render(() => Promise.resolve(plannerView({ lastPlannableDay: '2031-03-08' })));
    const next = el().querySelector<HTMLButtonElement>('[data-planner-next]');
    expect(next?.disabled).toBe(true);

    el().querySelector<HTMLButtonElement>('[data-planner-previous]')?.click();
    expect(reads).toBe(2);
  });

  it('jour fermé pour tous : un seul avis en tête des favoris, aucun sous les articles', async () => {
    const closed = { cause: 'day_closed' as const, reason: 'Fermé ce jour-là.' };
    await render(() =>
      Promise.resolve(
        plannerView({
          checks: ['VIE-001', 'PAI-001'].map((sku) =>
            lineCheck({ sku, day: PLANNER_DAY, quantityIndependent: true, blocking: closed }),
          ),
        }),
      ),
    );

    expect(el().querySelectorAll('[data-planner-favorites-notice]')).toHaveLength(1);
    expect(el().querySelector('[data-planner-favorites-notice]')?.textContent).toContain(
      COPY.tooLateFor.split('{days}')[0] ?? '',
    );
    expect(el().querySelector('[data-planner-not-orderable]')).toBeNull();
  });

  describe('la période ouverte sur aujourd’hui', () => {
    const parisDay = (n: number): string =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(
        new Date(Date.now() + n * 86_400_000),
      );

    it('aujourd’hui est la première colonne, avec son badge, même sans commande', async () => {
      await render(() =>
        Promise.resolve(
          plannerView({
            from: parisDay(0),
            to: parisDay(6),
            lastPlannableDay: parisDay(20),
            shownDays: [],
            days: [],
          }),
        ),
      );

      const first = el().querySelector('[data-planner-day]');
      expect(first?.getAttribute('data-planner-day')).toBe(parisDay(0));
      expect(first?.querySelector('[data-planner-today]')?.textContent).toContain(COPY.today);
    });

    it('la tuile « + » ajoute le lendemain du dernier jour', async () => {
      await render(() =>
        Promise.resolve(
          plannerView({
            from: parisDay(0),
            to: parisDay(6),
            lastPlannableDay: parisDay(20),
            shownDays: [parisDay(0)],
            days: [],
          }),
        ),
      );

      const tile = fixture.debugElement.query(By.css('[data-planner-next-day]'));
      (tile.componentInstance as FoldButtonIconComponent).clicked.emit(new MouseEvent('click'));
      fixture.detectChanges();

      expect(el().querySelector(`[data-planner-day="${parisDay(1)}"]`)).not.toBeNull();
      expect(el().querySelectorAll('[data-planner-day]')).toHaveLength(2);
    });

    it('la tuile « + » disparaît en bout de période', async () => {
      await render(() =>
        Promise.resolve(
          plannerView({
            from: parisDay(0),
            to: parisDay(1),
            lastPlannableDay: parisDay(20),
            shownDays: [parisDay(0), parisDay(1)],
            days: [],
          }),
        ),
      );

      expect(el().querySelector('[data-planner-next-day]')).toBeNull();
    });
  });

  describe('le mode d’aide', () => {
    const steps = (): string[] =>
      [...el().querySelectorAll('[data-planner-help-mark]')].map(
        (mark) => mark.getAttribute('data-step') ?? '',
      );

    afterEach(() => {
      localStorage.clear();
    });

    it('se bascule, se retient, et pose une pastille par zone présente', async () => {
      await render(() => Promise.resolve(plannerView()));
      const toggle = (): HTMLButtonElement | null =>
        el().querySelector<HTMLButtonElement>('[data-planner-help-toggle]');

      expect(steps()).toEqual([]);
      expect(toggle()?.getAttribute('aria-pressed')).toBe('false');

      toggle()?.click();
      fixture.detectChanges();

      expect(toggle()?.getAttribute('aria-pressed')).toBe('true');
      expect(toggle()?.textContent).toContain(COPY.helpOff);
      expect([...steps()].sort()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
      expect(localStorage.length).toBeGreaterThan(0);
    });

    it('sans commande remplie, les étapes d’articles n’ont pas de pastille', async () => {
      await render(() => Promise.resolve(plannerView({ days: [] })));
      el().querySelector<HTMLButtonElement>('[data-planner-help-toggle]')?.click();
      fixture.detectChanges();

      expect(steps()).not.toContain('5');
      expect(steps()).not.toContain('7');
      expect(steps()).toContain('4');
    });

    it('la pastille est nommée, reliée à son explication, ouverte au focus et fermée par Échap', async () => {
      await render(() => Promise.resolve(plannerView()));
      el().querySelector<HTMLButtonElement>('[data-planner-help-toggle]')?.click();
      fixture.detectChanges();

      const mark = el().querySelector<HTMLButtonElement>('[data-planner-help-mark][data-step="2"]');
      expect(mark?.getAttribute('aria-label')).toBe(
        COPY.helpMarkName.replace('{n}', '2').replace('{title}', COPY.helpSteps[1]?.title ?? ''),
      );
      const described = document.getElementById(mark?.getAttribute('aria-describedby') ?? '');
      expect(described?.textContent).toContain(COPY.helpSteps[1]?.text ?? '');

      const popover = (): FoldPopoverComponent =>
        fixture.debugElement
          .queryAll(By.directive(FoldPopoverComponent))
          .find((debug) => debug.nativeElement.contains(mark))
          ?.componentInstance as FoldPopoverComponent;
      mark?.dispatchEvent(new FocusEvent('focus'));
      fixture.detectChanges();
      expect(popover().open()).toBe(true);

      mark?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(popover().open()).toBe(false);
    });
  });

  it('la recherche cherche dans le catalogue ; choisir un produit le pose et ouvre « Ajouter à… »', async () => {
    await render(() => Promise.resolve(plannerView()));
    const combobox = fixture.debugElement.query(By.directive(FoldComboboxComponent))
      .componentInstance as FoldComboboxComponent<string>;

    combobox.searchChange.emit('baguet');
    fixture.detectChanges();
    expect(combobox.options()).toEqual([{ value: 'PAI-001', label: 'Baguette' }]);

    combobox.selectionChange.emit('PAI-001');
    fixture.detectChanges();

    const found = el().querySelector('[data-planner-found="PAI-001"]');
    expect(found?.getAttribute('draggable')).toBe('true');
    const menu = fixture.debugElement
      .queryAll(By.directive(FoldDropdownComponent))
      .find((debug) => found?.contains(debug.nativeElement as Node));
    expect((menu?.componentInstance as FoldDropdownComponent).open()).toBe(true);
  });
});
