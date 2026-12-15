import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { CsvExportButton } from './csv-export-button';

async function click(load: () => Promise<Blob>): Promise<{ saved: string[]; errors: unknown[] }> {
  const saved: string[] = [];
  const errors: unknown[] = [];
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
  TestBed.configureTestingModule({
    imports: [CsvExportButton],
    providers: [
      { provide: NotifyService, useValue: { error: (error: unknown) => errors.push(error) } },
    ],
  });
  const fixture = TestBed.createComponent(CsvExportButton);
  fixture.componentRef.setInput('load', load);
  fixture.componentRef.setInput('fileName', 'comptes-clients.csv');
  await fixture.whenStable();
  (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
  await fixture.whenStable();
  return { saved, errors };
}

describe('CsvExportButton', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('enregistre le fichier sous son nom', async () => {
    const { saved, errors } = await click(() => Promise.resolve(new Blob(['x'])));
    expect(saved).toEqual(['comptes-clients.csv']);
    expect(errors).toEqual([]);
  });

  it('dit un export raté, et n’enregistre rien', async () => {
    const failure = new Error('panne');
    const { saved, errors } = await click(() => Promise.reject(failure));
    expect(saved).toEqual([]);
    expect(errors).toEqual([failure]);
  });
});
