import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import type { HolderTransferred } from '../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { NotifyService } from '../../notify.service';
import {
  HolderTransferPanel,
  transferMessage,
  type HolderTransferPanelData,
} from '../panels/holder-transfer-panel/holder-transfer-panel';

const DATA: HolderTransferPanelData = {
  companyId: 'cmp_1',
  revision: 7,
  current: {
    firstName: 'Christophe',
    lastName: 'Dumont',
    fonction: 'Chef',
    email: 'dumont.c@ccas.fr',
    phone: '0600000000',
    role: '',
  },
};

const UNVERIFIED = new HttpErrorResponse({
  status: 409,
  error: { code: 'x', message: 'Cette adresse n’a pas été prouvée.' },
});

class RecordingCompanies {
  calls: { email: string; revision: number | null; key: string }[] = [];
  constructor(private readonly answer: HolderTransferred | HttpErrorResponse) {}
  transferHolder(
    _id: string,
    payload: { email: string },
    revision: number | null,
    key: string,
  ): Promise<HolderTransferred> {
    this.calls.push({ email: payload.email, revision, key });
    return this.answer instanceof HttpErrorResponse
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer);
  }
}

class RecordingNotify {
  successes: string[] = [];
  errors: string[] = [];
  success(message: string): void {
    this.successes.push(message);
  }
  error(_error: unknown, fallback = ''): void {
    this.errors.push(fallback);
  }
}

class RecordingRef {
  closed: unknown[] = [];
  close(value?: unknown): void {
    this.closed.push(value);
  }
}

function setup(answer: HolderTransferred | HttpErrorResponse) {
  const companies = new RecordingCompanies(answer);
  const notify = new RecordingNotify();
  const ref = new RecordingRef();
  TestBed.configureTestingModule({
    providers: [
      { provide: AdminCompaniesService, useValue: companies },
      { provide: NotifyService, useValue: notify },
      { provide: FoldPanelRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(HolderTransferPanel);
  fixture.componentRef.setInput('data', DATA);
  fixture.detectChanges();
  return { fixture, panel: fixture.componentInstance, companies, notify, ref };
}

function text(element: unknown): string {
  return (element as HTMLElement).textContent ?? '';
}

describe('changer l’adresse du détenteur', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('préremplit le détenteur actuel, adresse vide, et ne laisse pas continuer sans elle', () => {
    const { panel } = setup({ outcome: 'transferred', mailAccepted: true });

    expect(panel['draft']()).toMatchObject({ firstName: 'Christophe', email: '' });
    expect(panel['canContinue']()).toBe(false);
  });

  it('confirme en nommant les deux adresses et ce qui partira à la nouvelle', () => {
    const { fixture, panel, companies } = setup({ outcome: 'transferred', mailAccepted: true });
    panel['draft'].update((draft) => ({ ...draft, email: ' cuisine@ccas.fr ' }));
    panel['review']();
    fixture.detectChanges();

    const shown = text(fixture.nativeElement);
    expect(shown).toContain('dumont.c@ccas.fr');
    expect(shown).toContain('cuisine@ccas.fr');
    expect(shown).toContain("L'ancien détenteur reste gestionnaire");
    expect(companies.calls).toEqual([]);
  });

  it('envoie la révision lue et une clé d’intention, annonce et ferme', async () => {
    const { panel, companies, notify, ref } = setup({ outcome: 'transferred', mailAccepted: true });
    panel['draft'].update((draft) => ({ ...draft, email: 'cuisine@ccas.fr' }));
    panel['review']();

    await panel['confirm']();

    expect(companies.calls).toHaveLength(1);
    expect(companies.calls[0]).toMatchObject({ email: 'cuisine@ccas.fr', revision: 7 });
    expect(companies.calls[0]?.key).not.toBe('');
    expect(notify.successes[0]).toContain('Détention transférée');
    expect(ref.closed).toEqual([true]);
  });

  it('un refus du serveur reste dans le panneau, qui ne se ferme pas', async () => {
    const { fixture, panel, notify, ref } = setup(UNVERIFIED);
    panel['draft'].update((draft) => ({ ...draft, email: 'cuisine@ccas.fr' }));
    panel['review']();

    await panel['confirm']();
    fixture.detectChanges();

    expect(text(fixture.nativeElement)).toContain('Cette adresse n’a pas été prouvée.');
    expect(notify.errors).toEqual([]);
    expect(ref.closed).toEqual([]);
  });

  it('dit chaque issue sans l’arrondir', () => {
    expect(transferMessage({ outcome: 'unchanged', mailAccepted: false }, 'a@b.fr')).toEqual({
      tone: 'success',
      text: "C'est déjà l'adresse du détenteur.",
    });
    expect(transferMessage({ outcome: 'transferred', mailAccepted: false }, 'a@b.fr').tone).toBe(
      'warning',
    );
  });
});
