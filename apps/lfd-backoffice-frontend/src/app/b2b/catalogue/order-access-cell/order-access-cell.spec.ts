import { TestBed } from '@angular/core/testing';
import type { OrderAccess } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { accessChangeMessage } from '../order-access';
import { OrderAccessCell } from './order-access-cell';

function mount(access: OrderAccess) {
  const fixture = TestBed.createComponent(OrderAccessCell);
  fixture.componentRef.setInput('access', access);
  fixture.componentRef.setInput('name', 'Plat du jour');
  const sent: OrderAccess[] = [];
  fixture.componentInstance.changed.subscribe((next) => sent.push(next));
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const choose = (value: string): void => {
    const select = host.querySelector('select');
    if (select === null) {
      throw new Error('aucune liste');
    }
    select.value = value;
    select.dispatchEvent(new Event('change'));
    select.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const press = (label: string): void => {
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent.includes(label))
      ?.click();
    fixture.detectChanges();
  };
  return { host, sent, choose, press };
}

describe('OrderAccessCell — « Qui peut le commander »', () => {
  it('choisir dit ce qui va changer, et n’envoie rien avant « Appliquer »', () => {
    const { host, sent, choose, press } = mount('everyone');
    expect(host.textContent).not.toContain('Appliquer');

    choose('staff_only');
    expect(host.textContent).toContain('Aucun client ne le verra');
    expect(sent).toEqual([]);

    press('Appliquer');
    expect(sent).toEqual(['staff_only']);
  });

  it('« Annuler » remet le choix servi', () => {
    const { host, sent, choose, press } = mount('everyone');
    choose('selected_accounts');
    press('Annuler');

    expect(host.textContent).not.toContain('Appliquer');
    expect(sent).toEqual([]);
  });

  it('rouvrir à tous un article réservé dit combien de comptes perdent leur exclusivité', () => {
    expect(accessChangeMessage('everyone', 'selected_accounts', 3)).toContain('3 comptes choisis');
    expect(accessChangeMessage('selected_accounts', 'everyone', 0)).toContain('Aucun client');
  });
});
