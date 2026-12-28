import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EntryRules } from './entry-rules';

async function render(minimumAge: number | null, conditions: { readonly fr: string } | null) {
  const fixture = TestBed.createComponent(EntryRules);
  fixture.componentRef.setInput('minimumAge', minimumAge);
  fixture.componentRef.setInput('conditions', conditions);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('EntryRules', () => {
  it('dit l’âge et les conditions', async () => {
    const root = await render(18, { fr: 'Tenue correcte exigée.' });
    expect(root.querySelector('[data-minimum-age]')?.textContent).toContain('moins de 18 ans');
    expect(root.querySelector('[data-entry-conditions]')?.textContent).toBe(
      'Tenue correcte exigée.',
    );
  });

  it('n’affiche que ce qui est réglé, et rien du tout sinon', async () => {
    const conditions = await render(null, { fr: 'Pas de gros sac.' });
    expect(conditions.querySelector('[data-minimum-age]')).toBeNull();
    expect((await render(null, null)).querySelector('section')).toBeNull();
  });
});
