import { inputBinding, outputBinding } from '@angular/core';
import type { FolieEventPartyRequestState } from '@lfd/folie-event-contracts';

import { mount } from '../../../shared/table/table-testing';
import { JoinFriends } from './join-friends';

interface State {
  readonly open?: boolean;
  readonly partySize?: number | null;
  readonly request?: FolieEventPartyRequestState;
}

function open({ open: isOpen = true, partySize = null, request = 'none' }: State = {}) {
  const changed = vi.fn();
  const screen = mount(JoinFriends, [
    inputBinding('token', () => 'jeton'),
    inputBinding('open', () => isOpen),
    inputBinding('partySize', () => partySize),
    inputBinding('request', () => request),
    outputBinding('changed', changed),
  ]);
  const party = () => screen.host.querySelector('[data-party]')?.textContent ?? '';
  const enter = async () => {
    await screen.type('input', 'abcd-2345');
    await screen.click('[data-join]');
    return screen.http.expectOne((one) => one.url.endsWith('/table/join'));
  };
  return { ...screen, changed, party, enter };
}

describe('rejoindre des amis', () => {
  beforeEach(() => sessionStorage.clear());

  it.each([
    [{ outcome: 'joined', partySize: 6 }, 'Vous avez rejoint une tablée de 6.'],
    [{ outcome: 'pending', partySize: null }, 'Votre demande est envoyée à l’équipe'],
    [{ outcome: 'joined', partySize: null }, 'Ce code est le vôtre'],
  ])('dit la réponse %o', async (answer, words) => {
    const { enter, party, changed, settled } = open();
    const sent = await enter();
    expect(sent.request.body).toEqual({ code: 'abcd-2345' });
    sent.flush(answer);
    await settled();
    expect(party()).toContain(words);
    expect(changed).toHaveBeenCalled();
  });

  it('un code inconnu dit la phrase de l’API, et reste à corriger', async () => {
    const { enter, host, settled } = open();
    (await enter()).flush(
      { message: 'Ce code n’existe pas.' },
      { status: 404, statusText: 'Not Found' },
    );
    await settled();
    expect(host.querySelector('[data-refusal]')?.textContent).toContain('n’existe pas');
    expect(host.querySelector('input')?.value).toBe('abcd-2345');
  });

  it('préremplit le code de l’invitation, sans l’envoyer', () => {
    sessionStorage.setItem('folie-event:invitation', 'ABCD2345');
    const { host, http } = open();
    expect(host.querySelector('input')?.value).toBe('ABCD-2345');
    http.expectNone(() => true);
  });

  it('refusée, le dit ; la date limite passée, ne demande plus de code', () => {
    const { host, party } = open({ open: false, request: 'declined' });
    expect(party()).toContain('n’a pas pu vous réunir');
    expect(host.querySelector('input')).toBeNull();
  });
});
