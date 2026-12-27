import { TestBed } from '@angular/core/testing';
import type { OrderOpeningPatch, OrderOpeningView } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { commerceOperation } from '../../../../operations/commerce-operation.testing';
import { OrderOpeningService } from '../../order-opening.service';
import { PublicOperationDialog, type PublicOperationDialogData } from './public-operation-dialog';

const GALETTE = commerceOperation({
  key: 'galette-2027',
  name: { fr: 'Galette des rois' },
  state: 'open',
});
const VIEW = { ordersOpenToB2b: true, ordersOpenToB2c: true } as OrderOpeningView;

function mount(data: Partial<PublicOperationDialogData> = {}) {
  const update = vi.fn((_patch: OrderOpeningPatch) => Promise.resolve());
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [PublicOperationDialog],
    providers: [
      { provide: OrderOpeningService, useValue: { update, read: () => Promise.resolve(VIEW) } },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PublicOperationDialog);
  fixture.componentRef.setInput('data', {
    operations: [GALETTE],
    operationKey: null,
    ordersOpen: false,
    ...data,
  });
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const choose = (value: string): void => {
    fixture.componentInstance['choice'].set(value);
    fixture.detectChanges();
  };
  const save = async (): Promise<void> => {
    root.querySelector<HTMLButtonElement>('[data-dialog-save]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const effect = (): string => root.querySelector('[data-operation-effect]')?.textContent ?? '';
  return { fixture, update, close, root, choose, save, effect };
}

describe('PublicOperationDialog', () => {
  it('propose tout le catalogue et les opérations reçues, sans rien à enregistrer', () => {
    const { fixture, root, effect } = mount();

    expect(fixture.componentInstance['options']()).toEqual([
      { value: '', label: 'Tout le catalogue' },
      { value: 'galette-2027', label: 'Une opération : Galette des rois' },
    ]);
    expect(root.textContent).toContain('comme le cidre, doit être dans sa sélection');
    expect(effect()).toBe('');
    expect(root.querySelector<HTMLButtonElement>('[data-dialog-save]')?.disabled).toBe(true);
  });

  it('dit l’effet, envoie la seule clé choisie, et rend le réglage relu', async () => {
    const { update, close, choose, save, effect } = mount();
    choose('galette-2027');
    expect(effect()).toContain('ne verront plus que l’opération « Galette des rois »');
    await save();

    expect(update).toHaveBeenCalledWith({ b2cOperationKey: 'galette-2027' });
    expect(close).toHaveBeenCalledWith(VIEW);
  });

  it('🔴 revenir au catalogue, commandes ouvertes, s’annonce en alerte', async () => {
    const { fixture, update, choose, save, effect } = mount({
      operationKey: 'galette-2027',
      ordersOpen: true,
    });
    choose('');
    expect(effect()).toContain('Tout le catalogue sera aussitôt en vente');
    expect(fixture.componentInstance['warns']()).toBe(true);
    await save();

    expect(update).toHaveBeenCalledWith({ b2cOperationKey: null });
  });

  it('montre tel quel le refus du serveur, et reste ouvert', async () => {
    const { update, close, root, choose, save } = mount();
    update.mockRejectedValueOnce({ status: 409, error: { message: 'Elle est masquée.' } });
    choose('galette-2027');
    await save();

    expect(root.querySelector('[data-dialog-refusal]')?.textContent).toContain('Elle est masquée.');
    expect(close).not.toHaveBeenCalled();
  });
});
