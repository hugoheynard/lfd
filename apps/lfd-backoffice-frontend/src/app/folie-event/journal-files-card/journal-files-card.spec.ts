import { TestBed } from '@angular/core/testing';
import type { FolieEventLedgerExportFileView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { ledgerFile } from '../__tests__/fixtures';
import { JournalFilesCard } from './journal-files-card';

async function render(
  files: readonly FolieEventLedgerExportFileView[],
  downloading: string | null = null,
) {
  const fixture = TestBed.createComponent(JournalFilesCard);
  fixture.componentRef.setInput('files', files);
  fixture.componentRef.setInput('downloading', downloading);
  const download = vi.fn();
  fixture.componentInstance.download.subscribe(download);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { root, download };
}

describe('JournalFilesCard', () => {
  it('montre chaque fichier, son net signé, et le redemande au clic', async () => {
    const { root, download } = await render([ledgerFile('0001')]);
    const text = root.textContent?.replace(/\s/gu, ' ');
    expect(text).toContain('BIL-2030-0001');
    expect(text).toContain('-5,00 €');
    const button = root.querySelector<HTMLButtonElement>('[data-file="0001"]');
    expect(button?.getAttribute('aria-label')).toBe('Télécharger BIL-2030-0001');
    button?.click();
    expect(download).toHaveBeenCalledExactlyOnceWith(ledgerFile('0001'));
  });

  it('un téléchargement à la fois', async () => {
    const { root } = await render([ledgerFile('0001'), ledgerFile('0002')], '0001');
    expect(root.querySelector<HTMLButtonElement>('[data-file="0002"]')?.disabled).toBe(true);
  });

  it('sans fichier, le dit', async () => {
    const { root } = await render([]);
    expect(root.textContent).toContain('Aucun fichier généré');
  });
});
