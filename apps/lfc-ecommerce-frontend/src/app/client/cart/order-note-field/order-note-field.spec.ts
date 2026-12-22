import { TestBed } from '@angular/core/testing';

import { OrderNote } from '../order-note.service';
import { OrderNoteField } from './order-note-field';

async function render() {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(OrderNoteField);
  fixture.detectChanges();
  await fixture.whenStable();
  return {
    host: fixture.nativeElement as HTMLElement,
    note: TestBed.inject(OrderNote),
    fixture,
  };
}

function textarea(host: HTMLElement): HTMLTextAreaElement {
  const field = host.querySelector<HTMLTextAreaElement>('[data-order-note-input] textarea');
  if (field === null) {
    throw new Error('champ de la note introuvable');
  }
  return field;
}

describe('OrderNoteField (boutique)', () => {
  it('« Un mot pour nous », facultatif', async () => {
    const { host } = await render();

    const field = host.querySelector('[data-order-note-input]');
    expect(field?.textContent).toContain('Un mot pour nous');
    expect(field?.textContent).toContain('facultatif');
  });

  it('la saisie va au service', async () => {
    const { host, note, fixture } = await render();
    const field = textarea(host);
    field.value = 'Sonner deux fois';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(note.payload()).toBe('Sonner deux fois');
    expect(host.querySelector('[data-order-note-too-long]')).toBeNull();
  });

  it('trop longue, elle se dit', async () => {
    const { host, fixture } = await render();
    const field = textarea(host);
    field.value = 'x'.repeat(1001);
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(host.querySelector('[data-order-note-too-long]')).not.toBeNull();
  });
});
