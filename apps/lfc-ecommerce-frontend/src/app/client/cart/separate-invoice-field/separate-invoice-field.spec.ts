import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ClientContext } from '../../client-context.service';
import { FR } from '../../copy/fr';
import { ClientSeparateInvoice } from '../separate-invoice.service';
import { SeparateInvoiceField } from './separate-invoice-field';

/** Le service doublé : la réponse et le choix, sans HTTP. */
async function render(accepted: boolean) {
  const asked: string[] = [];
  const chosen = signal(false);
  const space = signal('cmp_1');
  const double = {
    accepted: signal(accepted),
    chosen,
    ensure: () => {
      asked.push(space());
    },
    choose: (on: boolean) => {
      chosen.set(on);
    },
  } satisfies Pick<ClientSeparateInvoice, 'accepted' | 'chosen' | 'ensure' | 'choose'>;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ClientSeparateInvoice, useValue: double },
      { provide: ClientContext, useValue: { prefix: space } },
    ],
  });
  const fixture = TestBed.createComponent(SeparateInvoiceField);
  fixture.detectChanges();
  await fixture.whenStable();
  return { host: fixture.nativeElement as HTMLElement, asked, chosen, space, fixture };
}

describe('SeparateInvoiceField', () => {
  it('lit la réponse à l’ouverture, puis à chaque changement d’espace', async () => {
    const { asked, space, fixture } = await render(true);
    space.set('cmp_2');
    fixture.detectChanges();

    expect(asked).toEqual(['cmp_1', 'cmp_2']);
  });

  it('une vraie case, non cochée, nommée et décrite par son aide', async () => {
    const { host } = await render(true);
    const box = host.querySelector<HTMLInputElement>('input[type="checkbox"]');

    expect(box?.checked).toBe(false);
    expect(box?.labels?.[0]?.textContent).toContain(FR.cart.separateInvoice);
    const describedBy = box?.getAttribute('aria-describedby') ?? '';
    expect(host.querySelector(`[id="${describedBy}"]`)?.textContent).toContain(
      FR.cart.separateInvoiceHint,
    );
  });

  it('le geste va au service', async () => {
    const { host, chosen } = await render(true);

    host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    expect(chosen()).toBe(true);
  });

  it('non acceptée : rien, sans message', async () => {
    const { host } = await render(false);

    expect(host.textContent?.trim()).toBe('');
  });
});
