import { TestBed } from '@angular/core/testing';
import { CelebrationForm } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { celebration } from '../seating-fixtures';

async function render(held: ReturnType<typeof celebration> | null = null) {
  const fixture = TestBed.createComponent(CelebrationForm);
  fixture.componentRef.setInput('formId', 'f');
  fixture.componentRef.setInput('booking', {
    ref: 'A',
    name: 'Dupont',
    guests: [{ ref: 'A-1', label: 'Marie' }],
    celebration: held,
  });
  const submitted = vi.fn();
  fixture.componentInstance.submitted.subscribe(submitted);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { form: fixture.componentInstance, root, submitted };
}

describe('CelebrationForm', () => {
  it('une autre occasion demande un détail', async () => {
    const { form, submitted } = await render();
    form.submit();
    form.set({ kind: 'other', note: '  ' });
    form.submit();
    expect(submitted).not.toHaveBeenCalled();
    form.set({ note: ' Départ en retraite ', guestRef: 'A-1', surprise: true });
    form.submit();
    expect(submitted).toHaveBeenCalledExactlyOnceWith({
      kind: 'other',
      note: 'Départ en retraite',
      guestRef: 'A-1',
      surprise: true,
    });
  });

  it('rappelle que ce n’est pas une commande, et où ne pas écrire une allergie', async () => {
    const { root } = await render();
    expect(root.textContent).toContain('une information, pas une commande');
    expect(root.textContent).toContain('N’écrivez pas d’allergie ici');
  });

  it('reprend ce qui était signalé', async () => {
    const { form } = await render(celebration({ kind: 'wedding', surprise: true }));
    expect(form.payload()).toEqual({
      kind: 'wedding',
      note: '',
      guestRef: null,
      surprise: true,
    });
  });
});
