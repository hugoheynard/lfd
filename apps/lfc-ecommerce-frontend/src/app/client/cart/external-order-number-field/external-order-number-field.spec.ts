import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ClientContext } from '../../client-context.service';
import { ClientExternalOrderNumber } from '../external-order-number.service';
import { ExternalOrderNumberField } from './external-order-number-field';

/** Le service doublé : le réglage et la saisie, sans HTTP. */
function referenceDouble(accepted: boolean) {
  const value = signal('');
  const asked: string[] = [];
  return {
    asked,
    value,
    double: {
      accepted: signal(accepted),
      value,
      tooLong: computed(() => value().trim().length > 50),
      ensure: () => asked.push('ensure'),
      set: (next: string) => value.set(next),
    } satisfies Pick<
      ClientExternalOrderNumber,
      'accepted' | 'value' | 'tooLong' | 'ensure' | 'set'
    >,
  };
}

async function render(accepted: boolean) {
  const service = referenceDouble(accepted);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ClientExternalOrderNumber, useValue: service.double },
      { provide: ClientContext, useValue: { prefix: signal('cmp_1') } },
    ],
  });
  const fixture = TestBed.createComponent(ExternalOrderNumberField);
  fixture.detectChanges();
  await fixture.whenStable();
  return { host: fixture.nativeElement as HTMLElement, service, fixture };
}

describe('ExternalOrderNumberField (boutique)', () => {
  it('lit le réglage à l’ouverture', async () => {
    const { service } = await render(true);

    expect(service.asked).toEqual(['ensure']);
  });

  it('une société qui en donne : « Votre référence de commande », facultative', async () => {
    const { host } = await render(true);

    const field = host.querySelector('[data-external-order-number-input]');
    expect(field?.textContent).toContain('Votre référence de commande');
    expect(field?.textContent).toContain('facultatif');
  });

  it('une société qui n’en donne pas : rien', async () => {
    const { host } = await render(false);

    expect(host.querySelector('[data-external-order-number]')).toBeNull();
  });

  it('la saisie va au service ; trop longue, elle se dit', async () => {
    const { host, service, fixture } = await render(true);
    const input = host.querySelector<HTMLInputElement>('[data-external-order-number-input] input');
    if (input === null) {
      throw new Error('champ de la référence introuvable');
    }
    input.value = 'x'.repeat(51);
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(service.value()).toBe('x'.repeat(51));
    expect(host.querySelector('[data-external-order-number-too-long]')).not.toBeNull();
  });
});
