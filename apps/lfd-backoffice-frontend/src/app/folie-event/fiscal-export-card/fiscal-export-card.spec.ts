import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ledgerEntity } from '../__tests__/fixtures';
import { LedgerService } from '../data/ledger.service';
import { FiscalExportCard } from './fiscal-export-card';

async function render() {
  const fiscalExport = vi.fn(async (_id: string, _from: string, _to: string) => new Blob(['x']));
  TestBed.configureTestingModule({
    providers: [{ provide: LedgerService, useValue: { fiscalExport } }],
  });
  const fixture = TestBed.createComponent(FiscalExportCard);
  fixture.componentRef.setInput('entity', ledgerEntity('le_1'));
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const card = fixture.componentInstance;
  const text = (selector: string) => root.querySelector(selector)?.textContent ?? null;
  const button = () => root.querySelector<HTMLButtonElement>('[data-fiscal-export]');
  const choose = async (from: string, to: string) => {
    card.from.set(from);
    card.to.set(to);
    await fixture.whenStable();
  };
  return { fixture, card, text, button, choose, fiscalExport };
}

describe('FiscalExportCard', () => {
  let saved: string[];

  beforeEach(() => {
    vi.restoreAllMocks();
    saved = [];
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
  });

  it('part sans période, et ne télécharge rien tant qu’elle est incomplète', async () => {
    const { card, text, button, choose, fiscalExport } = await render();
    expect(card.from()).toBe('');
    expect(card.to()).toBe('');
    expect(button()?.disabled).toBe(true);
    await choose('2030-01-01', '');
    expect(text('[data-obstacle]')).toContain('premier et le dernier jour');
    await card.download();
    expect(fiscalExport).not.toHaveBeenCalled();
  });

  it('refuse une période à l’envers, et dit pourquoi', async () => {
    const { text, button, choose } = await render();
    await choose('2030-02-01', '2030-01-31');
    expect(button()?.disabled).toBe(true);
    expect(text('[data-obstacle]')).toContain('avant le premier');
  });

  it('admet 366 jours compris, pas un de plus', async () => {
    const { text, button, choose } = await render();
    await choose('2028-01-01', '2028-12-31');
    expect(button()?.disabled).toBe(false);
    expect(text('[data-obstacle]')).toBeNull();
    await choose('2028-01-01', '2029-01-01');
    expect(button()?.disabled).toBe(true);
    expect(text('[data-obstacle]')).toContain('dépasse 366 jours');
  });

  it('télécharge la période de la société, sous un nom qui la dit', async () => {
    const { card, choose, fiscalExport } = await render();
    await choose('2030-01-01', '2030-01-31');
    await Promise.all([card.download(), card.download()]);
    expect(fiscalExport).toHaveBeenCalledExactlyOnceWith('le_1', '2030-01-01', '2030-01-31');
    expect(saved).toEqual(['folie-event-ventes-2030-01-01-2030-01-31.csv']);
  });

  it('un refus arrivé en fichier se lit dans les mots du serveur', async () => {
    const { fixture, card, text, choose, fiscalExport } = await render();
    const body = new Blob([JSON.stringify({ message: 'Le billet AB12CD est illisible.' })]);
    fiscalExport.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: body }));
    await choose('2030-01-01', '2030-01-31');
    await card.download();
    await fixture.whenStable();
    expect(text('[data-fiscal-refusal]')).toContain('Le billet AB12CD est illisible.');
    expect(saved).toEqual([]);
  });
});
