import { TestBed } from '@angular/core/testing';
import type { FolieEventCardCollection } from '@lfd/folie-event-contracts';

import { CardDesk, StripeLoader } from './card-desk';

const COLLECTION: FolieEventCardCollection = {
  kind: 'embedded',
  provider: 'stripe',
  publishableKey: 'pk_essai',
  token: 'pi_1_secret_2',
};

function desk(stripe: object | null) {
  TestBed.configureTestingModule({
    providers: [{ provide: StripeLoader, useValue: { load: () => Promise.resolve(stripe) } }],
  });
  return TestBed.inject(CardDesk).open(COLLECTION);
}

const stripeWith = (status: string | Error, confirm: () => Promise<object>) => ({
  elements: () => ({}),
  confirmPayment: confirm,
  retrievePaymentIntent: () =>
    status instanceof Error
      ? Promise.reject(status)
      : Promise.resolve({ paymentIntent: { status } }),
});

describe('la carte', () => {
  it.each([
    ['requires_payment_method', 'to_pay'],
    ['succeeded', 'sent'],
    ['processing', 'sent'],
    ['canceled', 'cancelled'],
  ])('intention %s : %s', async (status, progress) => {
    const card = await desk(stripeWith(status, () => Promise.resolve({})));
    expect(await card?.progress()).toBe(progress);
  });

  it('une carte refusée garde la phrase de la banque, et se réessaie', async () => {
    const refused = () => Promise.resolve({ error: { message: 'Fonds insuffisants.' } });
    const card = await desk(stripeWith('requires_payment_method', refused));
    expect(await card?.pay()).toEqual({ progress: 'to_pay', message: 'Fonds insuffisants.' });
  });

  it("une erreur après le débit n'est pas un refus", async () => {
    const cut = () => Promise.resolve({ error: { message: 'Connexion perdue.' } });
    const card = await desk(stripeWith('succeeded', cut));
    expect((await card?.pay())?.progress).toBe('sent');
  });

  it("coupé tout du long, dit qu'on ne sait pas", async () => {
    const card = await desk(
      stripeWith(new Error('réseau'), () => Promise.reject(new Error('réseau'))),
    );
    expect((await card?.pay())?.progress).toBe('unknown');
  });

  it('script injoignable : rien à monter', async () => {
    expect(await desk(null)).toBeNull();
  });
});
