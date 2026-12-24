import { inputBinding } from '@angular/core';

import { mount } from '../table/table-testing';
import { ShareText } from './share-text';

const open = () => mount(ShareText, [inputBinding('text', () => 'Bonjour')]);

describe('donner un message', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('copie le texte et le dit', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { host, click, settled } = open();
    await click('[data-copy]');
    await settled();
    expect(writeText).toHaveBeenCalledWith('Bonjour');
    expect(host.querySelector('[data-copied]')).not.toBeNull();
  });

  it('si la copie est refusée, montre le texte à prendre à la main', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: () => Promise.reject(new Error('non')) },
    });
    const { host, click, settled } = open();
    await click('[data-copy]');
    await settled();
    expect(host.querySelector('textarea')?.value).toBe('Bonjour');
  });

  it('ne propose le partage que si le téléphone le sait', () => {
    vi.stubGlobal('navigator', { clipboard: {} });
    expect(open().host.querySelector('[data-share]')).toBeNull();
  });

  it('refermer le partage n’est pas un échec', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('fermé', 'AbortError')));
    vi.stubGlobal('navigator', { clipboard: {}, share });
    const { host, click, settled } = open();
    await click('[data-share]');
    await settled();
    expect(share).toHaveBeenCalledWith({ text: 'Bonjour' });
    expect(host.querySelector('textarea')).toBeNull();
  });
});
