import { inputBinding, outputBinding, signal } from '@angular/core';

import { mount } from '../../../shared/table/table-testing';
import { InviteFriends } from './invite-friends';

const TOKEN = 'reg_1.empreinte';

function open(initial: string | null, isOpen = true) {
  const code = signal(initial);
  const changed = vi.fn();
  const screen = mount(InviteFriends, [
    inputBinding('token', () => TOKEN),
    inputBinding('code', code),
    inputBinding('evening', () => 'La Soirée, samedi à 21:00'),
    inputBinding('open', () => isOpen),
    outputBinding('changed', changed),
  ]);
  return { ...screen, code, changed };
}

describe('inviter des amis', () => {
  it('crée le code à la demande, par l’en-tête', async () => {
    const { host, http, click, changed, settled } = open(null);
    expect(host.querySelector('[data-code]')).toBeNull();
    await click('[data-create-code]');
    const { request, flush } = sentTo(http.expectOne((one) => one.url.endsWith('/table/code')));
    expect(request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
    expect(request.urlWithParams).not.toContain(TOKEN);
    flush({ code: 'ABCD2345' });
    await settled();
    expect(changed).toHaveBeenCalled();
  });

  it('le message porte le code dans le fragment, jamais le lien des billets', async () => {
    const writeText = vi.fn((text: string) => Promise.resolve(text));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { host, click } = open('ABCD2345');
    expect(host.querySelector('[data-code]')?.textContent).toBe('ABCD-2345');
    expect(host.textContent).toContain('l’équipe décide des places');
    await click('[data-copy]');
    const message = writeText.mock.calls[0]?.[0] ?? '';
    expect(message).toContain('ABCD-2345');
    expect(message).toContain('/invitation#ABCD2345');
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain('/billets');
    vi.unstubAllGlobals();
  });

  it('la date limite passée, le code se lit et ne se crée plus', () => {
    expect(open('ABCD2345', false).host.querySelector('button')).toBeNull();
  });
});

function sentTo(sent: {
  request: { headers: { get(name: string): string | null }; urlWithParams: string };
  flush(body: object): void;
}) {
  return { request: sent.request, flush: (body: object) => sent.flush(body) };
}
