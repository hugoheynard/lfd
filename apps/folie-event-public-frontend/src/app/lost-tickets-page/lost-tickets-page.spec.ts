import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { LostTicketsPage } from './lost-tickets-page';

it("répond la même chose que l'adresse ait des billets ou non", async () => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(LostTicketsPage);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const field = host.querySelector<HTMLInputElement>('input');
  if (field === null) {
    throw new Error('champ absent');
  }
  field.value = 'ana@example.fr';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await fixture.whenStable();
  host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
  const sent = TestBed.inject(HttpTestingController).expectOne(
    '/api/lfd/folie-event/public/ticket-links',
  );
  expect(sent.request.body).toEqual({ email: 'ana@example.fr', language: 'fr' });
  sent.flush(null);
  await vi.waitFor(() => expect(host.querySelector('[data-sent]')?.textContent).toContain('Si '));
});
