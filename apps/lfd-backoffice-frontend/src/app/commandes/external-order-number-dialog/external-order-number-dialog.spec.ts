import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { CorrectExternalOrderNumberPayload } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../notify.service';
import { AdminOrdersService } from '../orders.service';
import {
  ExternalOrderNumberDialog,
  type ExternalOrderNumberDialogData,
} from './external-order-number-dialog';

const DATA: ExternalOrderNumberDialogData = {
  orderId: 'ord_1',
  orderNumber: 'ORD-1042',
  current: 'PO-2026-0778',
  accepted: true,
};

const INVOICED =
  'La commande ORD-1042 est déjà facturée (F-2026-11-0042) : sa référence de commande ne change plus. Voyez avec la comptabilité.';

async function render(
  data: ExternalOrderNumberDialogData,
  correct: () => Promise<void> = () => Promise.resolve(),
): Promise<{
  fixture: ComponentFixture<ExternalOrderNumberDialog>;
  sent: CorrectExternalOrderNumberPayload[];
  closed: Promise<boolean | undefined>;
}> {
  const sent: CorrectExternalOrderNumberPayload[] = [];
  const ref = new FoldPanelRef<boolean>(1, () => undefined);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ExternalOrderNumberDialog],
    providers: [
      {
        provide: AdminOrdersService,
        useValue: {
          correctExternalOrderNumber: (
            _orderId: string,
            payload: CorrectExternalOrderNumberPayload,
          ) => {
            sent.push(payload);
            return correct();
          },
        } satisfies Pick<AdminOrdersService, 'correctExternalOrderNumber'>,
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(ExternalOrderNumberDialog);
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, sent, closed: ref.closed };
}

const host = (fixture: ComponentFixture<ExternalOrderNumberDialog>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

function type(fixture: ComponentFixture<ExternalOrderNumberDialog>, value: string): void {
  const input = host(fixture).querySelector<HTMLInputElement>(
    '[data-external-order-number-input] input',
  );
  if (input === null) {
    throw new Error('champ de la référence introuvable');
  }
  input.value = value;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

async function click(
  fixture: ComponentFixture<ExternalOrderNumberDialog>,
  selector: string,
): Promise<void> {
  host(fixture).querySelector<HTMLButtonElement>(selector)?.click();
  for (let pass = 0; pass < 3; pass += 1) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

const saveButton = (
  fixture: ComponentFixture<ExternalOrderNumberDialog>,
): HTMLButtonElement | null => host(fixture).querySelector('[data-external-order-number-save]');

describe('ExternalOrderNumberDialog', () => {
  it('rien de changé : Enregistrer n’est pas cliquable', async () => {
    const { fixture } = await render(DATA);

    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('envoie la référence rognée, et se ferme sur un succès', async () => {
    const { fixture, sent, closed } = await render(DATA);

    type(fixture, '  PO-2026-0791 ');
    await click(fixture, '[data-external-order-number-save]');

    expect(sent).toEqual([{ externalOrderNumber: 'PO-2026-0791' }]);
    await expect(closed).resolves.toBe(true);
  });

  it('« Effacer la référence » envoie null', async () => {
    const { fixture, sent } = await render(DATA);

    await click(fixture, '[data-external-order-number-clear]');

    expect(sent).toEqual([{ externalOrderNumber: null }]);
  });

  it('sans référence : rien à effacer', async () => {
    const { fixture } = await render({ ...DATA, current: undefined });

    expect(host(fixture).querySelector('[data-external-order-number-clear]')).toBeNull();
  });

  it('plus de 50 caractères : dit sous le champ, Enregistrer attend', async () => {
    const { fixture } = await render(DATA);

    type(fixture, 'x'.repeat(51));

    expect(host(fixture).querySelector('[data-external-order-number-too-long]')).not.toBeNull();
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('société qui ne donne plus de référence : effacer seulement', async () => {
    const { fixture } = await render({ ...DATA, accepted: false });

    expect(host(fixture).querySelector('[data-external-order-number-clear-only]')).not.toBeNull();
    expect(saveButton(fixture)).toBeNull();
    expect(host(fixture).querySelector('[data-external-order-number-clear]')).not.toBeNull();
  });

  it('déjà facturée : le message du serveur sous le champ, le dialogue reste ouvert', async () => {
    const { fixture } = await render(DATA, () =>
      Promise.reject(
        new HttpErrorResponse({
          status: 409,
          error: { code: 'external_order_number.already_invoiced', message: INVOICED },
        }),
      ),
    );

    type(fixture, 'PO-2026-0791');
    await click(fixture, '[data-external-order-number-save]');

    expect(
      host(fixture).querySelector('[data-external-order-number-refusal]')?.textContent,
    ).toContain(INVOICED);
  });

  it('réglage décoché : le refus se dit dans les mots de l’écran, avec le geste qui en sort', async () => {
    const { fixture } = await render({ ...DATA, current: undefined, accepted: null }, () =>
      Promise.reject(
        new HttpErrorResponse({
          status: 409,
          error: { code: 'external_order_number.not_accepted', message: 'refus' },
        }),
      ),
    );

    type(fixture, 'PO-1');
    await click(fixture, '[data-external-order-number-save]');

    expect(
      host(fixture).querySelector('[data-external-order-number-refusal]')?.textContent,
    ).toContain('Ce client donne une référence de commande');
  });
});
