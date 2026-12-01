import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { ORDERS_FR } from '../../copy/screens/orders.copy';
import {
  ExternalOrderNumberGateway,
  type ExternalOrderNumberOutcome,
} from '../external-order-number.gateway';
import {
  ExternalOrderNumberDialog,
  type ExternalOrderNumberDialogData,
} from './external-order-number-dialog';

const DATA: ExternalOrderNumberDialogData = {
  orderId: 'o-1',
  reference: 'ORD-1042',
  current: 'PO-2026-0778',
  accepted: true,
};

interface Mounted {
  readonly fixture: ComponentFixture<ExternalOrderNumberDialog>;
  readonly sent: [string, string | null][];
  readonly closed: unknown[];
  readonly el: HTMLElement;
}

async function mount(
  data: ExternalOrderNumberDialogData,
  outcome: ExternalOrderNumberOutcome = { kind: 'done' },
): Promise<Mounted> {
  const sent: [string, string | null][] = [];
  const closed: unknown[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ExternalOrderNumberDialog],
    providers: [
      { provide: FoldPanelRef, useValue: new FoldPanelRef(1, (result) => closed.push(result)) },
      {
        provide: ExternalOrderNumberGateway,
        useValue: {
          correct: (orderId: string, value: string | null) => {
            sent.push([orderId, value]);
            return Promise.resolve(outcome);
          },
        } satisfies Pick<ExternalOrderNumberGateway, 'correct'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(ExternalOrderNumberDialog);
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, sent, closed, el: fixture.nativeElement as HTMLElement };
}

function type(mounted: Mounted, value: string): void {
  const input = mounted.el.querySelector<HTMLInputElement>(
    '[data-external-order-number-input] input',
  );
  if (input === null) {
    throw new Error('champ de la référence introuvable');
  }
  input.value = value;
  input.dispatchEvent(new Event('input'));
  mounted.fixture.detectChanges();
}

async function click(mounted: Mounted, selector: string): Promise<void> {
  mounted.el.querySelector<HTMLButtonElement>(selector)?.click();
  for (let pass = 0; pass < 3; pass += 1) {
    await mounted.fixture.whenStable();
    mounted.fixture.detectChanges();
  }
}

const saveButton = (mounted: Mounted): HTMLButtonElement | null =>
  mounted.el.querySelector('[data-external-order-number-save]');

describe('ExternalOrderNumberDialog (boutique)', () => {
  it('rien de changé : Enregistrer n’est pas cliquable', async () => {
    const mounted = await mount(DATA);

    expect(saveButton(mounted)?.disabled).toBe(true);
  });

  it('envoie la référence rognée, et se ferme sur « saved »', async () => {
    const mounted = await mount(DATA);

    type(mounted, ' PO-2026-0791 ');
    await click(mounted, '[data-external-order-number-save]');

    expect(mounted.sent).toEqual([['o-1', 'PO-2026-0791']]);
    expect(mounted.closed).toEqual(['saved']);
  });

  it('« Effacer la référence » envoie null', async () => {
    const mounted = await mount(DATA);

    await click(mounted, '[data-external-order-number-clear]');

    expect(mounted.sent).toEqual([['o-1', null]]);
  });

  it('société qui n’en donne plus : effacer seulement, sans Enregistrer', async () => {
    const mounted = await mount({ ...DATA, accepted: false });

    expect(
      mounted.el.querySelector('[data-external-order-number-clear-only]')?.textContent,
    ).toContain(ORDERS_FR.externalOrderNumberClearOnly);
    expect(saveButton(mounted)).toBeNull();
    expect(mounted.el.querySelector('[data-external-order-number-clear]')).not.toBeNull();
  });

  it('plus de 50 caractères : dit sous le champ, Enregistrer attend', async () => {
    const mounted = await mount(DATA);

    type(mounted, 'x'.repeat(51));

    expect(mounted.el.querySelector('[data-external-order-number-too-long]')).not.toBeNull();
    expect(saveButton(mounted)?.disabled).toBe(true);
  });

  it('déjà facturée : le refus en clair, plus de champ, et la fermeture le rapporte', async () => {
    const mounted = await mount(DATA, { kind: 'refused', reason: 'invoiced' });

    type(mounted, 'PO-2026-0791');
    await click(mounted, '[data-external-order-number-save]');

    expect(mounted.el.querySelector('[data-external-order-number-refusal]')?.textContent).toContain(
      ORDERS_FR.externalOrderNumberRefusedInvoiced,
    );
    expect(mounted.el.querySelector('[data-external-order-number-input]')).toBeNull();
    expect(mounted.el.querySelector('[data-external-order-number-clear]')).toBeNull();

    mounted.fixture.componentInstance['cancel']();
    expect(mounted.closed).toEqual(['frozen']);
  });

  it('dans un devis de période : le refus en clair', async () => {
    const mounted = await mount(DATA, { kind: 'refused', reason: 'inPeriodQuote' });

    type(mounted, 'PO-2');
    await click(mounted, '[data-external-order-number-save]');

    expect(mounted.el.querySelector('[data-external-order-number-refusal]')?.textContent).toContain(
      ORDERS_FR.externalOrderNumberRefusedQuote,
    );
  });

  it('réglage décoché au serveur : le refus en clair, puis effacer seulement', async () => {
    const mounted = await mount(DATA, { kind: 'refused', reason: 'notAccepted' });

    type(mounted, 'PO-3');
    await click(mounted, '[data-external-order-number-save]');

    expect(mounted.el.querySelector('[data-external-order-number-refusal]')?.textContent).toContain(
      ORDERS_FR.externalOrderNumberRefusedNotAccepted,
    );
    expect(saveButton(mounted)).toBeNull();
    expect(mounted.el.querySelector('[data-external-order-number-clear]')).not.toBeNull();
  });
});
