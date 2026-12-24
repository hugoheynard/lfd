import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TermsOfUseTick } from '../terms-of-use';
import { TermsOfUseBox } from './terms-of-use-box';

const URL = '/api/lfd/folie-event/public/legal/site/terms_of_use';

function open() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const tick = TestBed.runInInjectionContext(() => new TermsOfUseTick());
  const fixture = TestBed.createComponent(TermsOfUseBox);
  fixture.componentRef.setInput('tick', tick);
  fixture.detectChanges();
  TestBed.tick();
  const read = TestBed.inject(HttpTestingController).expectOne(URL);
  return { tick, fixture, read, host: fixture.nativeElement as HTMLElement };
}

describe('la case des conditions d’utilisation', () => {
  it('publiées : il faut la cocher, et le lien ouvre cette version', async () => {
    const { tick, fixture, read, host } = open();
    expect(tick.ready()).toBe(false);
    read.flush({ versionId: 'v2' });
    await fixture.whenStable();
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/textes/v2');
    expect(tick.ready()).toBe(false);
    host.querySelector('input')?.click();
    await fixture.whenStable();
    expect(tick.ready()).toBe(true);
    expect(tick.versionId()).toBe('v2');
  });

  it('jamais publiées : rien à cocher', async () => {
    const { tick, fixture, read, host } = open();
    read.flush(null, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect(host.querySelector('input')).toBeNull();
    expect(tick.ready()).toBe(true);
  });

  it('illisibles : on ne fait pas comme si elles n’existaient pas', async () => {
    const { tick, fixture, read, host } = open();
    read.flush(null, { status: 500, statusText: 'Erreur' });
    await fixture.whenStable();
    expect(tick.ready()).toBe(false);
    expect(host.textContent).toContain('ne se lisent pas');
  });
});
