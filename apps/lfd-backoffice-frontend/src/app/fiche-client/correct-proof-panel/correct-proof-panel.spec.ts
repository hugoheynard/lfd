import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { CorrectMandateProofPayload } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MandatesService } from '../mandat/mandates.service';
import { CorrectProofPanel, type CorrectProofPanelData } from './correct-proof-panel';

const DATA: CorrectProofPanelData = {
  companyId: 'cmp_1',
  companyName: 'SARL DU REFUGE',
  siren: '123456782',
  accountLast4: '0159',
  mandate: {
    id: 'mdt_1',
    reference: 'RUM-1',
    status: 'active',
    scheme: 'B2B',
    last4: '',
    bankCode: '',
    country: '',
    // Minuit à Paris : le 26, pas le 25 que dirait l'UTC.
    acceptedAt: '2026-11-25T23:00:00.000Z',
    revokedAt: null,
    hasProof: true,
    proofFileName: 'mauvais.jpeg',
    proofRevision: 'rev_1',
  },
};

describe('CorrectProofPanel — remplacer le scan d’un mandat actif', () => {
  const correctProof =
    vi.fn<
      (
        companyId: string,
        mandateId: string,
        file: File,
        payload: CorrectMandateProofPayload,
        key: string,
      ) => Promise<void>
    >();
  const close = vi.fn();
  let fixture: ComponentFixture<CorrectProofPanel>;
  let host: HTMLElement;

  beforeEach(() => {
    correctProof.mockReset().mockResolvedValue();
    close.mockReset();
    URL.createObjectURL = () => 'blob:scan';
    URL.revokeObjectURL = () => undefined;
    TestBed.configureTestingModule({
      providers: [
        { provide: MandatesService, useValue: { correctProof } },
        { provide: FoldPanelRef, useValue: { close } },
      ],
    });
    fixture = TestBed.createComponent(CorrectProofPanel);
    fixture.componentRef.setInput('data', DATA);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  const submit = (): HTMLButtonElement | null =>
    host.querySelector<HTMLButtonElement>('[data-correct-submit]');

  function fill(): File {
    const file = new File(['%PDF'], 'bon.pdf', { type: 'application/pdf' });
    const panel = fixture.componentInstance;
    panel['pick']([file]);
    panel['signedAt'].set('2026-12-15');
    panel['reason'].set('Scan d’une autre société');
    fixture.detectChanges();
    return file;
  }

  it('dit la référence et le compte attendus, et la date en vigueur au jour de Paris', () => {
    const expected = host.querySelector('[data-expected]')?.textContent ?? '';
    expect(expected).toContain('RUM-1');
    expect(expected).toContain('0159');
    expect(host.textContent).toContain('26/11/2026');
  });

  it('montre le fichier avant l’envoi, et n’envoie rien d’incomplet', () => {
    expect(submit()?.disabled).toBe(true);
    fill();
    expect(host.querySelector('iframe[data-preview]')).not.toBeNull();
    expect(submit()?.disabled).toBe(false);
  });

  it('envoie la révision de la pièce vue, puis se ferme', async () => {
    const file = fill();
    submit()?.click();
    await fixture.whenStable();

    expect(correctProof).toHaveBeenCalledWith(
      'cmp_1',
      'mdt_1',
      file,
      { signedAt: '2026-12-15', reason: 'Scan d’une autre société', proofRevision: 'rev_1' },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un refus reste dans le panneau, avec la saisie', async () => {
    correctProof.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { code: 'x', message: 'La banque connaît déjà ce mandat.' },
      }),
    );
    fill();
    submit()?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('[data-correct-error]')?.textContent).toContain('La banque connaît');
    expect(close).not.toHaveBeenCalled();
    expect(submit()?.disabled).toBe(false);
  });
});
