import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ReferenceLifecycle } from './reference-lifecycle';

async function render(status: 'active' | 'archived') {
  const fixture = TestBed.createComponent(ReferenceLifecycle);
  fixture.componentRef.setInput('status', status);
  fixture.componentRef.setInput('name', 'Noir');
  fixture.componentRef.setInput('archiveMessage', 'Elle n’est plus proposée.');
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('ReferenceLifecycle', () => {
  it('en service, propose d’archiver et jamais de supprimer', async () => {
    const { root } = await render('active');
    expect(root.querySelector('[data-archive]')).not.toBeNull();
    expect(root.querySelector('[data-remove]')).toBeNull();
    expect(root.querySelector('[data-restore]')).toBeNull();
  });

  it('archivé, propose de restaurer ou de supprimer', async () => {
    const { fixture, root } = await render('archived');
    expect(root.querySelector('[data-archive]')).toBeNull();
    expect(root.querySelector('[data-remove]')).not.toBeNull();

    let restored = 0;
    fixture.componentInstance.restore.subscribe(() => (restored += 1));
    root.querySelector<HTMLButtonElement>('[data-restore]')?.click();
    expect(restored).toBe(1);
  });
});
