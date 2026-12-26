import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { PublicPickupSlot } from '@lfd/contracts';
import { FoldListboxComponent } from 'fold-ng';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type OrderDraft, OrderContextStore, type ServiceChoice } from '../../order-context.store';
import { OrderDoors } from '../../shop/order-doors';
import { ServicePoints } from '../../shop/pickup-points.store';
import { ShopClock } from '../../shop/shop-clock';
import { PublicSlots } from '../../shop/public-slots.gateway';
import { BookingPickup } from './booking-pickup';

const POINTS = [
  { id: 'labo', label: 'Le Labo', ville: 'Val d’Isère', ligne1: 'Rue du Labo' },
  { id: 'village', label: 'Le Village', ville: 'Val d’Isère', ligne1: 'Rue du Village' },
];
const slot = (time: string, open = true) => ({ time, open }) as PublicPickupSlot;

/** La veille du premier jour servi, 16 h 45 à Paris ; la limite tombe à 18 h. */
const now = signal(new Date('2030-01-03T15:45:00.000Z'));

const choice = signal<ServiceChoice | null>(null);
const draft = signal<OrderDraft | null>(null);
const slots = vi.fn((_house: string, _day: string) => Promise.resolve([slot('08:00')]));

/** Les portes, réduites à ce qu'elles écrivent dans la commande. */
const doors = {
  designate: vi.fn((point: { readonly id: string }) => {
    const date = choice()?.date ?? draft()?.date;
    choice.set(null);
    draft.set({ pickupAddressId: point.id, ...(date === undefined ? {} : { date }) });
  }),
  holdDay: vi.fn((point: { readonly id: string }, date: string) => {
    choice.set(null);
    draft.set({ pickupAddressId: point.id, date });
  }),
  holdSlot: vi.fn((point: { readonly id: string }, held: PublicPickupSlot) => {
    choice.set({
      mode: 'pickup',
      pickupAddressId: point.id,
      date: draft()?.date ?? '',
      window: { start: held.time, end: held.time },
    } as ServiceChoice);
  }),
};

async function mount(
  until: string | null = null,
  from = '2030-01-06',
  served = { date: '2030-01-04', orderUntil: '2030-01-03T17:00:00.000Z' as string | null },
): Promise<ComponentFixture<BookingPickup>> {
  TestBed.configureTestingModule({
    imports: [BookingPickup],
    providers: [
      {
        provide: ServicePoints,
        useValue: {
          pickups: signal(POINTS),
          days: signal(
            POINTS.map((point) => ({
              pickupAddressId: point.id,
              ...served,
            })),
          ),
          lastDay: signal(null),
        },
      },
      { provide: ShopClock, useValue: { now } },
      { provide: OrderDoors, useValue: doors },
      { provide: OrderContextStore, useValue: { choice, draft } },
      { provide: PublicSlots, useValue: { forDay: slots } },
    ],
  });
  const fixture = TestBed.createComponent(BookingPickup);
  fixture.componentRef.setInput('open', true);
  fixture.componentRef.setInput('from', from);
  fixture.componentRef.setInput('until', until);
  await fixture.whenStable();
  return fixture;
}

function listbox(fixture: ComponentFixture<BookingPickup>, name: 'day' | 'slot') {
  return fixture.debugElement.query(By.css(`[data-test="booking-${name}"]`))
    .componentInstance as FoldListboxComponent<string>;
}

async function pick(
  fixture: ComponentFixture<BookingPickup>,
  name: 'day' | 'slot',
  value: string,
): Promise<void> {
  listbox(fixture, name).selectionChange.emit(value);
  await fixture.whenStable();
}

beforeEach(() => {
  choice.set(null);
  draft.set(null);
  slots.mockClear();
  slots.mockResolvedValue([slot('08:00'), slot('09:00', false)]);
  vi.clearAllMocks();
});

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('BookingPickup', () => {
  it('les jours commencent avec l’opération, et finissent avec elle', async () => {
    const days = listbox(await mount('2030-01-08'), 'day').options();
    expect(days?.map((day) => ('value' in day ? day.value : null))).toEqual([
      '2030-01-06',
      '2030-01-07',
      '2030-01-08',
    ]);
  });

  it('un jour, puis un créneau : le retrait est complet', async () => {
    const fixture = await mount();
    expect(listbox(fixture, 'slot').disabled()).toBe(true);
    await pick(fixture, 'day', '2030-01-06');
    expect(slots).toHaveBeenCalledWith('labo', '2030-01-06');
    await pick(fixture, 'slot', '08:00');
    expect(doors.holdSlot).toHaveBeenCalledOnce();
    expect(listbox(fixture, 'slot').value()).toBe('08:00');
  });

  it('changer de point garde le jour, et l’heure si ce point l’a aussi', async () => {
    const fixture = await mount();
    await pick(fixture, 'day', '2030-01-06');
    await pick(fixture, 'slot', '08:00');
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLInputElement>('input[value="village"]')?.click();
    await fixture.whenStable();
    expect(choice()).toMatchObject({ pickupAddressId: 'village', date: '2030-01-06' });
  });

  it('« plus que… pour demain », tant que demain se commande', async () => {
    const line = (fixture: ComponentFixture<BookingPickup>) =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-test="booking-hurry"]');
    const fixture = await mount(null, '2030-01-01');
    expect(line(fixture)?.textContent).toBe('Plus que 1 h 15 pour commander pour demain !');

    // La galette se commande deux jours avant : demain est déjà passé pour elle.
    fixture.componentRef.setInput('limits', [
      { name: 'Galette', limit: { daysBefore: 2, time: '18:00' } },
    ]);
    await fixture.whenStable();
    expect(line(fixture)).toBeNull();
    expect(listbox(fixture, 'day').options()?.[0]).toMatchObject({ value: '2030-01-05' });
  });

  /** Régression : la limite propre des galettes cachait aujourd'hui, servi sur la vitrine. */
  it('propose aujourd’hui sur stock malgré la limite des galettes, sans rouvrir demain', async () => {
    const fixture = await mount(null, '2030-01-01', { date: '2030-01-03', orderUntil: null });
    fixture.componentRef.setInput('limits', [
      { name: 'Galette', limit: { daysBefore: 1, time: '14:00' } },
    ]);
    await fixture.whenStable();
    const days = listbox(fixture, 'day').options();
    expect(days?.slice(0, 2)).toMatchObject([{ value: '2030-01-03' }, { value: '2030-01-05' }]);
    const line = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-test="booking-today"]');
    expect(line()?.textContent).toBe('Retrait possible aujourd’hui');
    await pick(fixture, 'day', '2030-01-03');
    expect(listbox(fixture, 'day').value()).toBe('2030-01-03');
  });

  it('aujourd’hui à fabriquer reste tenu par la limite des galettes', async () => {
    const fixture = await mount(null, '2030-01-01', {
      date: '2030-01-03',
      orderUntil: '2030-01-03T17:00:00.000Z',
    });
    fixture.componentRef.setInput('limits', [
      { name: 'Galette', limit: { daysBefore: 1, time: '14:00' } },
    ]);
    await fixture.whenStable();
    expect(listbox(fixture, 'day').options()?.[0]).toMatchObject({ value: '2030-01-05' });
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-test="booking-today"]'),
    ).toBeNull();
  });

  it('se tait sur aujourd’hui quand son dernier créneau est passé', async () => {
    slots.mockResolvedValue([slot('08:00', false)]);
    const fixture = await mount(null, '2030-01-01', { date: '2030-01-03', orderUntil: null });
    await pick(fixture, 'day', '2030-01-03');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-test="booking-today"]'),
    ).toBeNull();
  });

  it('dit qu’un jour n’a plus de créneau', async () => {
    slots.mockResolvedValue([slot('08:00', false)]);
    const fixture = await mount();
    await pick(fixture, 'day', '2030-01-06');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Aucun créneau');
  });
});
