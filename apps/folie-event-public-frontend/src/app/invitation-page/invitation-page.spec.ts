import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { InvitationPage } from './invitation-page';

async function open(fragment: string | null) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { fragment: of(fragment) } },
    ],
  });
  const fixture = TestBed.createComponent(InvitationPage);
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  return host;
}

describe('l’invitation d’un ami', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('montre le code et le garde pour cet onglet', async () => {
    const host = await open('abcd2345');
    expect(host.querySelector('[data-code]')?.textContent).toBe('ABCD-2345');
    expect(sessionStorage.getItem('folie-event:invitation')).toBe('ABCD2345');
  });

  it('un lien coupé renvoie vers l’ami, et ne garde rien', async () => {
    const host = await open('ABC');
    expect(host.querySelector('[data-no-code]')).not.toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('au serveur, le HTML ne contient pas le code', async () => {
    vi.stubGlobal('ngServerMode', true);
    const host = await open('ABCD2345');
    expect(host.innerHTML).not.toMatch(/ABCD/u);
    expect(sessionStorage.length).toBe(0);
  });
});
