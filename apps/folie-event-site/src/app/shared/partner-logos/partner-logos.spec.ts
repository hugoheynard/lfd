import { TestBed } from '@angular/core/testing';
import type { FolieEventPublicPartnerView } from '@lfd/folie-event-contracts';
import { describe, expect, it } from 'vitest';

import { PartnerLogos } from './partner-logos';

async function render(partners: readonly FolieEventPublicPartnerView[]) {
  const fixture = TestBed.createComponent(PartnerLogos);
  fixture.componentRef.setInput('partners', partners);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('PartnerLogos', () => {
  it('un logo se nomme, et mène à son site sans lui donner notre page', async () => {
    const root = await render([
      { name: 'Ricard', logoUrl: '/r.png', website: 'https://ricard.com/' },
      { name: 'Evian', logoUrl: null, website: null },
    ]);
    const link = root.querySelector('a');
    expect(link?.getAttribute('rel')).toContain('noopener');
    expect(link?.querySelector('img')?.alt).toContain('Ricard');
    const [, name] = [...root.querySelectorAll('li')];
    expect(name?.textContent?.trim()).toBe('Evian');
    expect(name?.querySelector('a, img')).toBeNull();
  });

  it('sans partenaire, rien du tout', async () => {
    expect((await render([])).querySelector('section')).toBeNull();
  });
});
