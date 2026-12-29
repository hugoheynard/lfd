import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { ManualQuotesService } from '../manual-quotes.service';
import { ManualQuoteSigned } from './manual-quote-signed';

function render(attachSigned: (id: string, file: File) => Promise<void>, canWrite = true) {
  TestBed.configureTestingModule({
    imports: [ManualQuoteSigned],
    providers: [
      { provide: ManualQuotesService, useValue: { attachSigned } },
      { provide: NotifyService, useValue: { success: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ManualQuoteSigned);
  fixture.componentRef.setInput('quote', { id: 'q1', number: 'DV-1', state: 'sent', signed: null });
  fixture.componentRef.setInput('canWrite', canWrite);
  let changes = 0;
  fixture.componentInstance.changed.subscribe(() => (changes += 1));
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const deposit = async (file: File): Promise<void> => {
    fixture.debugElement
      .query(By.css('[data-signed-deposit]'))
      .triggerEventHandler('filesPicked', [file]);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  return { fixture, host, deposit, changes: () => changes };
}

describe('ManualQuoteSigned', () => {
  it('joint le fichier choisi, puis demande de relire le devis', async () => {
    const sent: string[] = [];
    const page = render((id, file) => {
      sent.push(`${id}:${file.name}`);
      return Promise.resolve();
    });
    await page.deposit(new File(['%PDF-'], 'signe.pdf'));
    expect(sent).toEqual(['q1:signe.pdf']);
    expect(page.changes()).toBe(1);
  });

  it('dit le refus du serveur, sans faire croire que le fichier est joint', async () => {
    const page = render(() =>
      Promise.reject({ error: { message: 'Pièce invalide : un PDF ou une photo est attendu.' } }),
    );
    await page.deposit(new File(['x'], 'devis.xlsx'));
    expect(page.host.querySelector('[data-signed-error]')?.textContent).toContain('Pièce invalide');
    expect(page.changes()).toBe(0);
  });

  it('montre l’exemplaire joint ; sans le droit d’écrire, rien ne se dépose', () => {
    const page = render(() => Promise.resolve(), false);
    page.fixture.componentRef.setInput('quote', {
      id: 'q1',
      number: 'DV-1',
      state: 'invoiced',
      signed: { fileName: 'signe.pdf', receivedAt: '2026-12-29T10:00:00.000Z' },
    });
    page.fixture.detectChanges();
    expect(page.host.querySelector('[data-signed-name]')?.textContent).toContain('signe.pdf');
    expect(page.host.querySelector('[data-signed-download]')).not.toBeNull();
    expect(page.host.querySelector('[data-signed-deposit]')).toBeNull();
  });
});
