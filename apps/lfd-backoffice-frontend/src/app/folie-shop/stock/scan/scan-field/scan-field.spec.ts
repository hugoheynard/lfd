import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ScanSignal } from '../data/scan-signal';
import { ScanField } from './scan-field';

async function render() {
  const signals = { accepted: vi.fn(), refused: vi.fn() };
  TestBed.configureTestingModule({ providers: [{ provide: ScanSignal, useValue: signals }] });
  const fixture = TestBed.createComponent(ScanField);
  const codes: string[] = [];
  fixture.componentInstance.scanned.subscribe((code) => codes.push(code));
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await fixture.whenStable();
  return { fixture, field: fixture.componentInstance, root, signals, codes };
}

describe('ScanField', () => {
  it('prend le focus, rend le code lu, se vide et garde le focus', async () => {
    const { fixture, root, codes } = await render();
    const input = root.querySelector('input');
    expect(document.activeElement).toBe(input);
    if (input !== null) {
      input.value = ' 3760123456789 ';
      input.dispatchEvent(new Event('input'));
    }
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(codes).toEqual(['3760123456789']);
    expect(input?.value).toBe('');
    expect(document.activeElement).toBe(input);
  });

  it('une Entrée à vide ne compte rien', async () => {
    const { field, codes } = await render();
    field.submit();
    expect(codes).toEqual([]);
  });

  it('ramène au champ la frappe d’une douchette partie ailleurs', async () => {
    const { root } = await render();
    const input = root.querySelector('input');
    input?.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(document.activeElement).toBe(input);
  });

  it('répond en son et en texte ; une précision ne sonne pas deux fois', async () => {
    const { fixture, root, signals } = await render();
    fixture.componentRef.setInput('verdict', { tone: 'refused', message: 'Code non reconnu : X.' });
    await fixture.whenStable();
    expect(signals.refused).toHaveBeenCalledWith('Code non reconnu : X.');
    expect(root.querySelector('[data-verdict]')?.textContent).toContain('Code non reconnu : X.');
    fixture.componentRef.setInput('verdict', { tone: 'accepted', message: 'A', quiet: true });
    await fixture.whenStable();
    expect(signals.accepted).toHaveBeenCalledWith('A', true);
  });
});
