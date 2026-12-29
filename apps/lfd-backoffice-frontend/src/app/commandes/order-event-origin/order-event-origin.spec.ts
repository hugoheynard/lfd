import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { AdminOrderEventOriginView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { OrderEventOrigin } from './order-event-origin';

const ORIGIN: AdminOrderEventOriginView = {
  eventId: 'evt_1',
  eventName: 'Réveillon',
  organizerName: 'CRAZEATIVITY',
  purchaseOrderNumber: 'BC-2026-0001',
};

function mount(origin: AdminOrderEventOriginView | null, canOpen = true): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: PermissionsStore, useValue: { can: () => canOpen } }],
  });
  const fixture = TestBed.createComponent(OrderEventOrigin);
  fixture.componentRef.setInput('origin', origin);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const textOf = (el: HTMLElement): string => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

describe('OrderEventOrigin — la commande passée depuis un bon', () => {
  it('dit l’événement, le bon et l’organisateur, et mène à l’événement', () => {
    const el = mount(ORIGIN);
    expect(textOf(el)).toBe('Événement Réveillon · bon BC-2026-0001 · commandé par CRAZEATIVITY');
    expect(el.querySelector('[data-event-origin-link]')?.getAttribute('href')).toBe(
      '/evenements/evt_1',
    );
  });

  it('sans le droit des événements, le nomme sans lien', () => {
    const el = mount(ORIGIN, false);
    expect(textOf(el)).toContain('Événement Réveillon · bon');
    expect(el.querySelector('a')).toBeNull();
  });

  it('sans organisateur, s’arrête au bon ; une commande ordinaire ne dit rien', () => {
    expect(textOf(mount({ ...ORIGIN, organizerName: null }))).toBe(
      'Événement Réveillon · bon BC-2026-0001',
    );
    expect(textOf(mount(null))).toBe('');
  });
});
