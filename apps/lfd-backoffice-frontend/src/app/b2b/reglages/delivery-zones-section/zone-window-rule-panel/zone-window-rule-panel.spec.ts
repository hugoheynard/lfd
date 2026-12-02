import { TestBed } from '@angular/core/testing';
import type { DeliveryZoneWindowRulePayload } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ZoneWindowRulePanel } from './zone-window-rule-panel';

/**
 * **Une règle de la grille d'une zone.** Ce qu'elle tient : un pas qui ne
 * divise pas la plage ne part pas (le serveur le refuserait), et une pastille
 * vide n'est pas une pastille.
 */
function mount(rule: DeliveryZoneWindowRulePayload | null) {
  const ref = new FoldPanelRef<DeliveryZoneWindowRulePayload>(1, () => undefined);
  TestBed.configureTestingModule({
    imports: [ZoneWindowRulePanel],
    providers: [{ provide: FoldPanelRef, useValue: ref }],
  });
  const fixture = TestBed.createComponent(ZoneWindowRulePanel);
  fixture.componentRef.setInput('data', { rule });
  fixture.detectChanges();
  return { panel: fixture.componentInstance, ref, fixture };
}

describe('ZoneWindowRulePanel', () => {
  it('pose une règle de tous les jours, sans pastille quand la case est vide', () => {
    const { panel, ref } = mount(null);
    const close = vi.spyOn(ref, 'close');
    panel['badge'].set('   ');

    panel['submit']();

    expect(close).toHaveBeenCalledWith({
      weekday: null,
      startTime: '06:00',
      endTime: '09:00',
      slotMinutes: 60,
      badge: null,
    });
  });

  it('refuse un pas qui ne divise pas la plage', () => {
    const { panel, ref } = mount(null);
    const close = vi.spyOn(ref, 'close');
    panel['slotMinutes'].set(45);

    expect(panel['leftover']()).toBe(0);
    panel['endTime'].set('08:00');

    expect(panel['leftover']()).toBe(30);
    expect(panel['canSubmit']()).toBe(false);
    panel['submit']();
    expect(close).not.toHaveBeenCalled();
  });

  it('se préremplit de la règle modifiée et rend son jour', () => {
    const { panel, ref } = mount({
      weekday: 'tue',
      startTime: '10:00',
      endTime: '12:00',
      slotMinutes: 30,
      badge: 'Seconde tournée',
    });
    const close = vi.spyOn(ref, 'close');

    expect(panel['dayChoice']()).toBe('tue');
    panel['onDay']('any');
    panel['submit']();

    expect(close).toHaveBeenCalledWith({
      weekday: null,
      startTime: '10:00',
      endTime: '12:00',
      slotMinutes: 30,
      badge: 'Seconde tournée',
    });
  });
});
