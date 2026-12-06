import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { DeliveryAddressView, PublicPickupSlot } from '@lfd/contracts';
import { FoldDangerZoneComponent, FoldListboxComponent, FoldPanelRef } from 'fold-ng';

import { ClientAddresses } from '../../client-addresses.service';
import { plannerCopy } from '../../copy/screens/planner.copy';
import { ServicePoints } from '../../shop/pickup-points.store';
import { PublicSlots } from '../../shop/public-slots.gateway';
import type { PlannerChoice } from '../planner-cards';
import { PLANNER_DAY } from '../planner.fixture';
import { PlannerOrderDialog, type PlannerOrderDialogData } from './planner-order-dialog';

const COPY = plannerCopy('fr');
const EARLY = { start: '07:00', end: '09:00' };
const LATE = { start: '11:00', end: '12:00' };

const CHALET: DeliveryAddressView = {
  id: 'adr_1',
  label: 'Chalet',
  ligne1: '1 route du Col',
  ligne2: '',
  codePostal: '73150',
  ville: "Val d'Isère",
  pays: 'France',
  isDefault: true,
  procedureStepCount: 0,
  depositAllowed: false,
  specs: {
    note: '',
    slotList: { mode: 'everyday', slots: [EARLY, LATE] },
    deliveryContact: null,
    gps: null,
    signatureRequired: null,
  },
};

/** Un créneau publié par le point, de 7 h à 9 h à Paris (heure d'hiver). */
const PUBLISHED = [
  { startAt: '2031-03-04T06:00:00.000Z', endAt: '2031-03-04T08:00:00.000Z' },
] as const satisfies readonly Pick<PublicPickupSlot, 'startAt' | 'endAt'>[];

let fixture: ComponentFixture<PlannerOrderDialog>;
let closes: (PlannerChoice | undefined)[];
const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

async function render(data: Partial<PlannerOrderDialogData> = {}): Promise<void> {
  closes = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlannerOrderDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ServicePoints,
        useValue: {
          pickups: signal([{ id: 'pt_labo', label: 'Le Labo' }]),
          hydrate: () => Promise.resolve(),
        },
      },
      { provide: ClientAddresses, useValue: { deliveries: signal([CHALET]) } },
      {
        provide: PublicSlots,
        useValue: { forDay: () => Promise.resolve(PUBLISHED) },
      },
      {
        provide: FoldPanelRef,
        useValue: new FoldPanelRef<PlannerChoice>(1, (result) => closes.push(result)),
      },
    ],
  });
  fixture = TestBed.createComponent(PlannerOrderDialog);
  fixture.componentRef.setInput('data', {
    day: PLANNER_DAY,
    routing: null,
    window: null,
    taken: [],
    remove: null,
    ...data,
  } satisfies PlannerOrderDialogData);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

function pick(selector: string, value: string): void {
  const listbox = fixture.debugElement.query(By.css(selector));
  (listbox.componentInstance as FoldListboxComponent<string>).selectionChange.emit(value);
  fixture.detectChanges();
}

function confirm(): HTMLButtonElement | null {
  return el().querySelector<HTMLButtonElement>('[data-planner-order-confirm]');
}

describe('PlannerOrderDialog', () => {
  it('prérempli du retrait de la boutique, propose les créneaux publiés du point', async () => {
    await render({
      routing: { method: 'pickup', deliveryAddress: null, pickupAddressId: 'pt_labo' },
    });

    pick('[data-planner-order-window]', '07:00-09:00');
    await fixture.whenStable();
    confirm()?.click();

    expect(closes).toEqual([
      {
        window: EARLY,
        routing: { method: 'pickup', deliveryAddress: null, pickupAddressId: 'pt_labo' },
      },
    ]);
  });

  it('en livraison, rend l’adresse postale du carnet et un créneau de son carnet', async () => {
    await render();

    pick('[data-planner-order-method]', 'delivery');
    pick('[data-planner-order-place]', 'adr_1');
    pick('[data-planner-order-window]', '11:00-12:00');
    confirm()?.click();

    expect(closes[0]?.routing).toEqual({
      method: 'delivery',
      pickupAddressId: null,
      deliveryAddress: {
        label: 'Chalet',
        ligne1: '1 route du Col',
        ligne2: '',
        codePostal: '73150',
        ville: "Val d'Isère",
        pays: 'France',
      },
    });
    expect(closes[0]?.window).toEqual(LATE);
  });

  it('refuse un créneau qu’une autre commande du jour a déjà, avec la phrase', async () => {
    await render({ taken: [LATE] });

    pick('[data-planner-order-method]', 'delivery');
    pick('[data-planner-order-place]', 'adr_1');
    pick('[data-planner-order-window]', '11:00-12:00');

    expect(el().querySelector('[data-planner-order-taken]')?.textContent).toContain(
      COPY.windowTaken,
    );
    expect(confirm()?.disabled).toBe(true);
  });

  it('« Changer » garde l’heure de la commande et ne valide qu’un vrai changement', async () => {
    const current: PlannerChoice = {
      window: EARLY,
      routing: { method: 'pickup', deliveryAddress: null, pickupAddressId: 'pt_labo' },
    };
    await render(current);

    expect(confirm()?.disabled).toBe(true);

    pick('[data-planner-order-method]', 'delivery');
    pick('[data-planner-order-place]', 'adr_1');
    confirm()?.click();

    expect(closes[0]?.window).toEqual(EARLY);
    expect(closes[0]?.routing?.method).toBe('delivery');
  });

  it('sans suppression possible, pas de zone de suppression', async () => {
    await render();

    expect(el().querySelector('[data-planner-remove]')).toBeNull();
  });

  it('un refus de suppression reste dans le dialogue, ouvert', async () => {
    await render({ remove: () => Promise.resolve('Ce jour se commande.') });

    const zone = fixture.debugElement.query(By.css('[data-planner-remove]'));
    (zone.componentInstance as FoldDangerZoneComponent).confirmed.emit('');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().querySelector('[data-planner-remove-refusal]')?.textContent).toContain(
      'Ce jour se commande.',
    );
    expect(closes).toEqual([]);
  });

  it('une suppression réussie ferme le dialogue', async () => {
    await render({ remove: () => Promise.resolve(null) });

    const zone = fixture.debugElement.query(By.css('[data-planner-remove]'));
    (zone.componentInstance as FoldDangerZoneComponent).confirmed.emit('');
    await fixture.whenStable();

    expect(closes).toEqual([undefined]);
  });
});
