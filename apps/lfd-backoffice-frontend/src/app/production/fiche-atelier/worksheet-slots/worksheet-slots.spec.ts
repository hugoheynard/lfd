import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { WorkshopLine } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { type SlotEntry, type SlotRecord, WorksheetSlots } from './worksheet-slots';

/**
 * La vue par tranche : une carte par heure, une seule « La prochaine », les
 * gestes remontent la ligne et le manque de SON palier.
 */

const NOW = 7 * 60 + 56;

function line(over: Partial<WorkshopLine> = {}): WorkshopLine {
  return {
    sku: 'CRO',
    productName: 'Croissant au beurre',
    quantity: 240,
    saleUnit: 'piece',
    containerLabel: null,
    done: false,
    initials: null,
    doneAt: null,
    produced: 130,
    remaining: 110,
    surplus: 0,
    batches: [],
    container: { unitsPerContainer: 30, singular: 'plaque' },
    deadlines: [
      { quantity: 120, before: '07:00' },
      { quantity: 120, before: '09:30' },
    ],
    ...over,
  };
}

const TARTE = line({
  sku: 'TAR',
  productName: 'Tartelette citron',
  quantity: 24,
  produced: 0,
  remaining: 24,
  container: null,
  deadlines: [{ quantity: 24, before: '07:45' }],
});

function render(
  lines: readonly WorkshopLine[],
  compact = false,
  now = NOW,
): ComponentFixture<WorksheetSlots> {
  const fixture = TestBed.createComponent(WorksheetSlots);
  fixture.componentRef.setInput('lines', lines);
  fixture.componentRef.setInput('now', now);
  fixture.componentRef.setInput('compact', compact);
  fixture.detectChanges();
  return fixture;
}

const states = (el: HTMLElement): (string | null)[] =>
  [...el.querySelectorAll('[data-slot-state]')].map((node) => node.getAttribute('data-slot-state'));

describe('la vue par tranche', () => {
  it('range les cartes par heure, avec leur état', () => {
    const el: HTMLElement = render([line(), TARTE]).nativeElement;

    expect(states(el)).toEqual(['met', 'over', 'next']);
    expect(el.textContent).toContain('Dépassée · 11 min');
    expect(el.textContent).toContain('La prochaine');
    expect(el.textContent).toContain('Tenue');
  });

  // Le rouge : tranche DÉPASSÉE et pièces manquantes, rien d'autre (Hugo, 2026-11-01).
  it('ne rougit pas un produit pas commencé dont la tranche est à l’heure', () => {
    const el: HTMLElement = render([TARTE], false, 7 * 60).nativeElement;

    expect(states(el)).toEqual(['next']);
    expect(el.querySelector('.ws-slot.is-over')).toBeNull();
    expect(el.querySelector('fold-meter.alert')).toBeNull();
  });

  it('rougit un produit qui manque dans une tranche dépassée', () => {
    const el: HTMLElement = render([TARTE], false, 8 * 60).nativeElement;

    expect(states(el)).toEqual(['over']);
    expect(el.querySelector('.ws-slot.is-over')).not.toBeNull();
    expect(el.querySelector('fold-meter.alert')).not.toBeNull();
  });

  it('dit le manque du palier et « palier 2 sur 2 · plaque de 30 »', () => {
    const el: HTMLElement = render([line()]).nativeElement;
    const rows = [...el.querySelectorAll('[data-slot-row]')];

    expect(rows[1]?.querySelector('.ws-miss')?.textContent?.trim()).toBe('110');
    expect(rows[1]?.querySelector('.ws-sub')?.textContent?.trim()).toBe(
      'palier 2 sur 2 · plaque de 30',
    );
    expect(rows[1]?.querySelector('.ws-figures')?.textContent?.trim()).toBe('10 / 120');
  });

  it('« + 1 plaque » remonte une fournée de la ligne', () => {
    const fixture = render([line()]);
    const recorded: SlotRecord[] = [];
    fixture.componentInstance.recorded.subscribe((value) => recorded.push(value));

    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((node) => node.textContent?.includes('+ 1 plaque'))
      ?.click();

    expect(recorded.map((value) => [value.line.sku, value.quantity])).toEqual([['CRO', 30]]);
  });

  it('« Saisir » demande le pavé, prérempli du manque du palier', () => {
    const fixture = render([line()]);
    const entered: SlotEntry[] = [];
    fixture.componentInstance.entered.subscribe((value) => entered.push(value));

    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((node) => node.textContent?.trim() === 'Saisir')
      ?.click();

    expect(entered.map((value) => value.preset)).toEqual([110]);
  });

  it('au téléphone, un seul bouton par rangée', () => {
    const el: HTMLElement = render([line(), TARTE], true).nativeElement;

    expect(
      [...el.querySelectorAll('.ws-actions')].map((node) => node.querySelectorAll('button').length),
    ).toEqual([1, 1]);
  });

  it('en lecture seule, aucun bouton', () => {
    const fixture = TestBed.createComponent(WorksheetSlots);
    fixture.componentRef.setInput('lines', [line(), TARTE]);
    fixture.componentRef.setInput('now', NOW);
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelectorAll('button').length).toBe(0);
    expect(el.querySelectorAll('.ws-actions').length).toBe(0);
    expect(el.querySelectorAll('[data-slot-row]').length).toBeGreaterThan(0);
  });

  it('sans lecture seule, les gestes restent', () => {
    const el: HTMLElement = render([line(), TARTE]).nativeElement;

    expect(el.querySelectorAll('button').length).toBeGreaterThan(0);
  });

  /** Régression : en tranche, une ligne toujours vert offrait « + 1 plaque » et « Saisir ». */
  it('une ligne toujours vert n’offre que « Problème »', () => {
    const fixture = render([line({ trackingLevel: 'always_green' })]);
    const reported: WorkshopLine[] = [];
    fixture.componentInstance.problem.subscribe((value) => reported.push(value));
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];

    expect(buttons.map((node) => node.textContent?.trim())).toEqual(['Problème']);
    buttons[0]?.click();
    expect(reported.map((value) => value.sku)).toEqual(['CRO']);
  });

  /** Régression : en tranche, une ligne simple offrait « + 1 plaque » et « Saisir ». */
  it('une ligne simple offre « Fait » et « Problème »', () => {
    const fixture = render([line({ trackingLevel: 'simple' })]);
    const done: WorkshopLine[] = [];
    fixture.componentInstance.done.subscribe((value) => done.push(value));
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];

    expect(buttons.map((node) => node.textContent?.trim())).toEqual(['Fait', 'Problème']);
    buttons[0]?.click();
    expect(done.map((value) => value.sku)).toEqual(['CRO']);
  });
});
