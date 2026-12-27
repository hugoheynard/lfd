import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type {
  EventKind,
  EventOrderTermsView,
  EventQuoteView,
  ManualQuoteSummaryView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldListboxComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { ManualQuotesService } from '../../finance/manual-invoicing/manual-quotes.service';
import { NotifyService } from '../../notify.service';
import { EventsService } from '../events.service';
import { EventQuoteCard } from './event-quote-card';

const TERMS: EventOrderTermsView = {
  companyId: 'cmp_1',
  companyName: 'Alpina',
  buyerUserId: 'u1',
  buyerName: 'Ana Roy',
  settlement: 'transfer',
  deposit: { kind: 'percent', percent: 30 },
};
const DRAFT: EventQuoteView = { id: 'q1', number: 'DV-LFC-2027-1', state: 'draft' };
const FINANCE: readonly StaffPermission[] = [
  'manual_invoices:read',
  'manual_invoices:write',
  'company_finance:read',
];

type QuoteLite = Pick<ManualQuoteSummaryView, 'id' | 'number' | 'state' | 'buyerId'>;
const QUOTES: readonly QuoteLite[] = [
  { id: 'mine', number: 'DV-1', state: 'draft', buyerId: 'cmp_1' },
  { id: 'dead', number: 'DV-2', state: 'declined', buyerId: 'cmp_1' },
  { id: 'other', number: 'DV-3', state: 'sent', buyerId: 'cmp_2' },
];

async function render(
  options: {
    kind?: EventKind;
    terms?: EventOrderTermsView | null;
    quote?: EventQuoteView;
    canWrite?: boolean;
    granted?: readonly StaffPermission[];
  } = {},
) {
  const granted = options.granted ?? FINANCE;
  const set: (string | null)[] = [];
  let listed = 0;
  let changed = 0;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: NotifyService,
        useValue: { success: () => {}, refused: () => {}, error: () => {} },
      },
      {
        provide: ManualQuotesService,
        useValue: {
          list: async () => {
            listed += 1;
            return { quotes: QUOTES };
          },
        },
      },
      {
        provide: EventsService,
        useValue: {
          setQuote: async (_id: string, quoteId: string | null) => {
            set.push(quoteId);
          },
        } satisfies Pick<EventsService, 'setQuote'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventQuoteCard);
  fixture.componentRef.setInput('eventId', 'evt_1');
  fixture.componentRef.setInput('kind', options.kind ?? 'customer');
  fixture.componentRef.setInput('terms', options.terms === undefined ? TERMS : options.terms);
  fixture.componentRef.setInput('quote', options.quote ?? null);
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  fixture.componentInstance.changed.subscribe(() => {
    changed += 1;
  });
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  return {
    fixture,
    settle,
    root: fixture.nativeElement as HTMLElement,
    set,
    listed: () => listed,
    changed: () => changed,
  };
}

describe('EventQuoteCard', () => {
  it('interne : ni devis ni facture, et aucune lecture', async () => {
    const view = await render({ kind: 'internal', terms: null });
    expect(view.root.querySelector('[data-internal]')).not.toBeNull();
    expect(view.root.querySelector('[data-create-quote]')).toBeNull();
    expect(view.listed()).toBe(0);
  });

  it('sans client, renvoie à l’étape 2', async () => {
    const view = await render({ terms: null });
    expect(view.root.querySelector('[data-no-customer]')?.textContent).toContain('étape 2');
    expect(view.listed()).toBe(0);
  });

  it('rappelle les conditions, et crée le devis prérempli de l’événement', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-conditions]')?.textContent).toContain('30 % du total TTC');
    expect(root.querySelector('[data-create-quote]')?.getAttribute('href')).toBe(
      '/finance/devis/nouveau?evenement=evt_1',
    );
  });

  it('ne propose que les devis vivants de ce client, et en rattache un', async () => {
    const view = await render();
    const box = view.fixture.debugElement.query(By.css('[data-attach]'))
      .componentInstance as FoldListboxComponent<string>;
    const offered = JSON.stringify(box.options());
    expect(offered).toContain('DV-1');
    expect(offered).not.toContain('DV-2');
    expect(offered).not.toContain('DV-3');
    box.selectionChange.emit('mine');
    await view.settle();
    view.root.querySelector<HTMLElement>('[data-attach-save]')?.click();
    await view.settle();
    expect(view.set).toEqual(['mine']);
    expect(view.changed()).toBe(1);
  });

  it('dit où en est le devis, l’ouvre et le détache', async () => {
    const view = await render({ quote: DRAFT });
    expect(view.root.querySelector('[data-quote]')?.textContent).toContain('Brouillon');
    expect(view.root.querySelector('[data-next-gesture]')?.textContent).toContain('envoyez-le');
    expect(view.root.querySelector('[data-open-quote]')?.getAttribute('href')).toBe(
      '/finance/devis/q1',
    );
    view.fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed');
    await view.settle();
    expect(view.set).toEqual([null]);
  });

  it('facturé, il ne se détache plus', async () => {
    const { root } = await render({ quote: { ...DRAFT, state: 'invoiced' } });
    expect(root.querySelector('[data-detach]')).toBeNull();
    expect(root.querySelector('[data-next-gesture]')?.textContent).toContain('une seule facture');
  });

  it('sans le droit des factures libres, nomme le droit et ne lit rien', async () => {
    const view = await render({ granted: [] });
    expect(view.root.querySelector('[data-missing-right]')?.textContent).toContain(
      'Factures libres',
    );
    expect(view.root.querySelector('[data-create-quote]')).toBeNull();
    expect(view.listed()).toBe(0);
    const linked = await render({ granted: [], quote: DRAFT });
    expect(linked.root.querySelector('[data-quote]')?.textContent).toContain('DV-LFC-2027-1');
    expect(linked.root.querySelector('[data-open-quote]')).toBeNull();
  });
});
