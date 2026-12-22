import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  FolieEventEventView,
  FolieEventPaymentSettings,
  SetFolieEventPaymentPayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { SalesService } from '../data/sales.service';
import type { PaymentDraft } from '../data/payment-draft';
import { PaymentFields } from '../payment-fields/payment-fields';
import { SalePaymentCard } from './sale-payment-card';

const SAVED: FolieEventPaymentSettings = {
  vatRatePercent: 5.5,
  holdMinutes: 10,
  latePaymentPolicy: 'refund',
  paymentMethods: ['card'],
  cardAccount: 'compte-a',
};
const paying = (change: Partial<FolieEventPaymentSettings> = {}, version = 7) =>
  event({ version, payment: { ...SAVED, ...change } });

async function render(
  held: FolieEventEventView,
  cardAccounts: () => Promise<{ accounts: readonly string[] }> = async () => ({
    accounts: ['compte-a', 'compte-b'],
  }),
  editable = true,
) {
  const setPayment = vi.fn(
    async (_id: string, _payload: SetFolieEventPaymentPayload): Promise<void> => undefined,
  );
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: SalesService, useValue: { cardAccounts, setPayment } },
    ],
  });
  const fixture = TestBed.createComponent(SalePaymentCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, setPayment, changed };
}

/** Une saisie, comme les champs partagés l'écrivent. */
function edit(card: SalePaymentCard, change: Partial<PaymentDraft>): void {
  card.draft.update((draft) => ({ ...draft, ...change }));
}

function options(fixture: ComponentFixture<SalePaymentCard>) {
  const fields: PaymentFields = fixture.debugElement.query(
    By.directive(PaymentFields),
  ).componentInstance;
  return fields.accountOptions();
}

describe('SalePaymentCard', () => {
  it('choisir un compte accepte la carte ; « Aucun » ferme tout moyen', async () => {
    const { fixture, card, setPayment } = await render(
      paying({ cardAccount: null, paymentMethods: [] }),
    );
    edit(card, { account: 'compte-b' });
    await card.save();
    expect(setPayment).toHaveBeenLastCalledWith('ev_1', {
      ...SAVED,
      version: 7,
      paymentMethods: ['card'],
      cardAccount: 'compte-b',
    });
    fixture.componentRef.setInput('event', paying({ cardAccount: 'compte-b' }, 8));
    await fixture.whenStable();
    edit(card, { account: '' });
    await card.save();
    expect(setPayment).toHaveBeenLastCalledWith('ev_1', {
      ...SAVED,
      version: 8,
      paymentMethods: [],
      cardAccount: null,
    });
  });

  it('un compte plus prêt reste choisi, et repart avec les moyens tels que lus', async () => {
    const { fixture, card, setPayment } = await render(
      paying({ cardAccount: 'compte-z', paymentMethods: ['card', 'transfer'] }),
    );
    expect(options(fixture).map(({ label }) => label)).toEqual([
      'Aucun',
      'compte-a',
      'compte-b',
      'compte-z (pas prêt)',
    ]);
    edit(card, { vatRate: '' });
    await card.save();
    expect(setPayment).toHaveBeenCalledExactlyOnceWith('ev_1', {
      ...SAVED,
      version: 7,
      vatRatePercent: null,
      paymentMethods: ['card', 'transfer'],
      cardAccount: 'compte-z',
    });
  });

  it('un compte choisi sans la carte la coche en enregistrant', async () => {
    const { card, setPayment } = await render(paying({ paymentMethods: [] }));
    expect(card.canSave()).toBe(true);
    await card.save();
    expect(setPayment.mock.calls[0]?.[1]).toMatchObject({
      cardAccount: 'compte-a',
      paymentMethods: ['card'],
    });
  });

  it('les comptes illisibles : c’est dit, le compte est gardé, le reste s’enregistre', async () => {
    const { fixture, card, root, setPayment } = await render(paying(), async () => {
      throw refusal('Base en maintenance.');
    });
    expect(root.querySelector('[data-accounts-error]')?.textContent).toContain('maintenance');
    expect(root.querySelector('[data-no-account]')).toBeNull();
    expect(options(fixture)).toContainEqual({ value: 'compte-a', label: 'compte-a' });
    edit(card, { holdMinutes: 15 });
    await card.save();
    expect(setPayment.mock.calls[0]?.[1]).toMatchObject({
      cardAccount: 'compte-a',
      paymentMethods: ['card'],
      holdMinutes: 15,
    });
  });

  it('aucun compte prêt : dit où en faire rattacher un', async () => {
    const { root } = await render(paying({ cardAccount: null, paymentMethods: [] }), async () => ({
      accounts: [],
    }));
    expect(root.querySelector('[data-no-account]')?.textContent).toContain('fiche Finance');
  });

  it('de 5 à 30 minutes entières, un taux lisible, et rien d’inchangé', async () => {
    const { card } = await render(paying());
    expect(card.canSave()).toBe(false);
    for (const [minutes, accepted] of [
      [4, false],
      [5, true],
      [30, true],
      [31, false],
      [7.5, false],
      [null, false],
    ] as const) {
      edit(card, { holdMinutes: minutes });
      expect(card.canSave()).toBe(accepted);
    }
    edit(card, { holdMinutes: 10 });
    edit(card, { vatRate: '5,50' });
    expect(card.canSave()).toBe(false);
    edit(card, { vatRate: 'abc' });
    expect(card.canSave()).toBe(false);
    edit(card, { vatRate: '10' });
    expect(card.canSave()).toBe(true);
  });

  it('attend la version relue avant un second envoi, sans perdre la saisie', async () => {
    const { fixture, card, setPayment, changed } = await render(paying());
    edit(card, { holdMinutes: 15 });
    await card.save();
    expect(changed).toHaveBeenCalledOnce();
    edit(card, { vatRate: '10' });
    await card.save();
    expect(setPayment).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('event', paying({ holdMinutes: 15 }, 8));
    await fixture.whenStable();
    expect(card.draft().vatRate).toBe('10');
    await card.save();
    expect(setPayment.mock.lastCall?.[1]).toMatchObject({ version: 8, vatRatePercent: 10 });
  });

  it('un refus s’affiche tel quel, la saisie reste', async () => {
    const { fixture, card, root, setPayment, changed } = await render(paying());
    setPayment.mockRejectedValueOnce(refusal('Ce compte n’encaisse plus.'));
    edit(card, { latePolicy: 'overbook' });
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Ce compte n’encaisse plus.',
    );
    expect(card.draft().latePolicy).toBe('overbook');
    expect(changed).not.toHaveBeenCalled();
  });

  it('en lecture seule, ou pendant qu’un autre réglage part, rien ne s’enregistre', async () => {
    const { fixture, card } = await render(paying());
    edit(card, { holdMinutes: 15 });
    fixture.componentRef.setInput('waiting', true);
    expect(card.canSave()).toBe(false);
    TestBed.resetTestingModule();
    const reader = await render(paying(), undefined, false);
    edit(reader.card, { holdMinutes: 15 });
    expect(reader.card.canSave()).toBe(false);
    expect(reader.root.querySelector('[data-save]')).toBeNull();
  });
});
