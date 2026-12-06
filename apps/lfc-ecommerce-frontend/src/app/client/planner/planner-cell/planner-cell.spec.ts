import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ShopItemView } from '@lfd/contracts';
import type { PlannedColumnView, PlannedLineCheckView } from '@lfd/shop-contracts';

import { plannerCopy } from '../../copy/screens/planner.copy';
import { ShopCatalogue } from '../../shop/shop-catalogue.store';
import { type CellTotal, cellOfDirect } from '../planner-cards';
import { cellOfColumn, type PlannerCell } from '../planner-grid';
import { lineCheck, plannedColumn } from '../planner.fixture';
import { PlannerCellComponent, type PlannerTarget } from './planner-cell';

const COPY = plannerCopy('fr');
const ITEMS: Readonly<Record<string, Partial<ShopItemView>>> = {
  'VIE-001': { sku: 'VIE-001', name: 'Croissant', minQuantity: 6 },
};

let fixture: ComponentFixture<PlannerCellComponent>;
const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

interface Render {
  readonly cell?: PlannerCell;
  readonly column?: PlannedColumnView;
  readonly checks?: readonly PlannedLineCheckView[];
  readonly total?: CellTotal;
  readonly editable?: boolean;
  readonly targets?: readonly PlannerTarget[];
  readonly dropState?: string | null;
}

function render(options: Render = {}): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlannerCellComponent],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ShopCatalogue, useValue: { itemOf: (sku: string) => ITEMS[sku] ?? null } },
    ],
  });
  fixture = TestBed.createComponent(PlannerCellComponent);
  fixture.componentRef.setInput(
    'cell',
    options.cell ?? cellOfColumn(options.column ?? plannedColumn()),
  );
  fixture.componentRef.setInput('label', 'mar. 4 mars, 7 h – 9 h');
  fixture.componentRef.setInput('heading', 'Retrait · Le Labo · 7 h – 9 h');
  fixture.componentRef.setInput('checks', options.checks ?? []);
  fixture.componentRef.setInput('total', options.total);
  fixture.componentRef.setInput('editable', options.editable ?? true);
  fixture.componentRef.setInput('targetsFor', () => options.targets ?? []);
  fixture.componentRef.setInput('dropState', options.dropState ?? null);
  fixture.detectChanges();
}

describe('PlannerCellComponent', () => {
  it('montre le total HT du devis, marqué indicatif', () => {
    render({ total: 8420 });

    expect(el().textContent).toContain('84,20 € HT');
    expect(el().textContent).toContain(COPY.indicative);
  });

  it('une ligne qui bloquerait la commande est en avertissement, avec la phrase du refus', () => {
    render({
      checks: [
        lineCheck({
          columnId: 'col_1',
          blocking: { cause: 'deadline_closed', reason: 'Commandes fermées depuis mar. 10 h.' },
        }),
      ],
    });

    const line = el().querySelector('[data-planner-line="VIE-001"]');
    expect(line?.classList).toContain('is-blocking');
    expect(el().querySelector('[data-planner-blocking]')?.textContent).toContain(
      'Commandes fermées depuis mar. 10 h.',
    );
    expect(el().querySelector('[data-planner-blocking-count]')?.textContent).toContain(
      COPY.blockingOne,
    );
  });

  it('« − » à la quantité minimale retire la ligne entière', () => {
    render({ column: plannedColumn({ lines: [{ sku: 'VIE-001', quantity: 6 }] }) });
    const changes: { sku: string; quantity: number }[] = [];
    fixture.componentInstance.quantityChange.subscribe((change) => changes.push(change));

    el().querySelector<HTMLButtonElement>(`fold-button-icon[icon="minus"] button`)?.click();

    expect(changes).toEqual([{ sku: 'VIE-001', quantity: 0 }]);
  });

  it('« ＋ » ajoute un pas de l’article', () => {
    render({ column: plannedColumn({ lines: [{ sku: 'VIE-001', quantity: 6 }] }) });
    const changes: { sku: string; quantity: number }[] = [];
    fixture.componentInstance.quantityChange.subscribe((change) => changes.push(change));

    el().querySelector<HTMLButtonElement>(`fold-button-icon[icon="plus"] button`)?.click();

    expect(changes).toEqual([{ sku: 'VIE-001', quantity: 7 }]);
  });

  it('pendant un glisser, une case refusée dit pourquoi et ne prend pas le dépôt', () => {
    render({ dropState: 'Pas commandable ce jour-là.' });
    const drops: number[] = [];
    fixture.componentInstance.dropped.subscribe(() => drops.push(1));

    expect(el().querySelector('[data-planner-drop-refusal]')?.textContent).toContain(
      'Pas commandable ce jour-là.',
    );
    el()
      .querySelector('[data-planner-cell]')
      ?.dispatchEvent(new Event('drop', { cancelable: true }));
    expect(drops).toEqual([]);
  });

  it('une case qui accepte prend le dépôt', () => {
    render({ dropState: '' });
    const drops: number[] = [];
    fixture.componentInstance.dropped.subscribe(() => drops.push(1));

    el()
      .querySelector('[data-planner-cell]')
      ?.dispatchEvent(new Event('drop', { cancelable: true }));

    expect(drops).toEqual([1]);
  });

  it('une case commandée le dit et mène à sa commande, sans geste d’édition', () => {
    render({
      column: plannedColumn({ status: 'placed', orderId: 'ord_42' }),
      editable: false,
    });

    expect(el().querySelector('[data-planner-state]')?.textContent).toContain(COPY.states.placed);
    expect(el().querySelector('a')?.getAttribute('href')).toBe('/mes-commandes/ord_42');
    expect(el().querySelector('fold-button-icon[icon="plus"]')).toBeNull();
    expect(el().querySelector('[data-planner-change]')).toBeNull();
  });

  /**
   * Régression : une commande directe se disait « Commandée » quel que soit son
   * statut, même retirée ou livrée.
   */
  it('une commande directe dit où elle en est, avec les mots de « Mes commandes »', () => {
    const direct = {
      origin: 'direct' as const,
      id: 'ord_7',
      orderNumber: 'C-7',
      day: '2031-03-04',
      routing: {
        method: 'delivery' as const,
        deliveryAddress: null,
        pickupAddressId: null,
        window: null,
      },
      lines: [{ sku: 'VIE-001', quantity: 6 }],
    };
    render({ cell: cellOfDirect({ ...direct, status: 'fulfilled' }), editable: false });
    expect(el().querySelector('[data-planner-state]')?.textContent).toContain(
      COPY.directDelivered.fulfilled,
    );

    render({ cell: cellOfDirect({ ...direct, status: 'confirmed' }), editable: false });
    expect(el().querySelector('[data-planner-state]')?.textContent).toContain(
      COPY.directStates.confirmed,
    );
  });

  it('une case gelée mais pas encore commandée dit de modifier la commande', () => {
    render({ editable: false });

    expect(el().querySelector('[data-planner-converts]')?.textContent).toContain(COPY.frozen);
  });

  it('remplie sans mode ni heure, elle dit de les choisir avant son gel', () => {
    const convertsAt = new Date(Date.now() + 86_400_000).toISOString();
    render({ column: plannedColumn({ routing: null, convertsAt }) });

    const callout = el().querySelector('[data-planner-not-saved]')?.textContent ?? '';
    expect(callout).toContain(COPY.chooseBefore.split('{when}')[0] ?? '');
    expect(callout).not.toContain('{when}');
  });

  it('manquée faute de mode et d’heure, elle dit pourquoi', () => {
    const reason = 'Mode et heure jamais choisis avant la fermeture du jour.';
    render({
      column: plannedColumn({
        routing: null,
        status: 'missed',
        refusal: { cause: 'no_routing', reason },
      }),
      editable: false,
    });

    expect(el().querySelector('[data-planner-state]')?.textContent).toContain(COPY.states.missed);
    expect(el().textContent).toContain(reason);
    expect(el().querySelector('[data-planner-not-saved]')).toBeNull();
  });

  it('commandée : badges sous le titre, « Voir la commande » en pied, un seul menu en tête', () => {
    render({ column: plannedColumn({ status: 'placed', orderId: 'ord_1' }), editable: false });

    const head = el().querySelector('[data-planner-card-heading]');
    expect(head?.querySelector('fold-badge')).toBeNull();
    expect(el().querySelector('.badges [data-planner-state]')?.textContent).toContain(
      COPY.states.placed,
    );
    expect(el().querySelector('.badges [data-planner-origin]')?.textContent).toContain(
      COPY.originPlanned,
    );
    expect(el().querySelector('.foot [data-planner-view-order]')?.getAttribute('href')).toBe(
      '/mes-commandes/ord_1',
    );
    expect(head?.querySelectorAll('[foldbutton], fold-button-icon')).toHaveLength(1);
    expect(head?.querySelector('[data-planner-copy]')).not.toBeNull();
    expect(head?.querySelector('[data-planner-change]')).toBeNull();
  });
});
