import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { CounterParticularCard } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { CounterParticularsService } from '../counter-particulars.service';
import { CONTACT_TAKEN, ParticularPicker } from './particular-picker';

function card(id: string, patch: Partial<CounterParticularCard> = {}): CounterParticularCard {
  return {
    id,
    firstName: 'Jeanne',
    lastName: '',
    maskedEmail: 'j***@exemple.fr',
    maskedPhone: '06 •• •• •• 12',
    connectable: false,
    noShowCount: 0,
    ...patch,
  };
}

interface Api {
  search: ReturnType<typeof vi.fn>;
  create: ReturnType<typeof vi.fn>;
}

function mount(api: Partial<Api>): {
  fixture: ComponentFixture<ParticularPicker>;
  api: Api;
  chosen: CounterParticularCard[];
} {
  const full: Api = {
    search: api.search ?? vi.fn(() => Promise.resolve([])),
    create: api.create ?? vi.fn(() => Promise.resolve('u_new')),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: CounterParticularsService, useValue: full }],
  });
  const fixture = TestBed.createComponent(ParticularPicker);
  const chosen: CounterParticularCard[] = [];
  fixture.componentInstance.chosen.subscribe((c) => chosen.push(c));
  fixture.detectChanges();
  return { fixture, api: full, chosen };
}

const el = (f: ComponentFixture<ParticularPicker>) => f.nativeElement as HTMLElement;

function fill(f: ComponentFixture<ParticularPicker>): void {
  f.componentInstance['firstName'].set('Jeanne');
  f.componentInstance['email'].set('jeanne@exemple.fr');
  f.componentInstance['phone'].set('0612345612');
}

describe('ParticularPicker — chercher, puis choisir', () => {
  it('ne cherche rien en deçà de deux caractères', async () => {
    const { fixture, api } = mount({});
    await fixture.componentInstance.search('j');
    expect(api.search).not.toHaveBeenCalled();
  });

  it('montre la fiche et ses non retirées, et ne choisit JAMAIS seule, même à résultat unique', async () => {
    const { fixture, chosen } = mount({
      search: vi.fn(() => Promise.resolve([card('u1', { noShowCount: 2, lastName: 'Martin' })])),
    });
    await fixture.componentInstance.search('jea');
    fixture.detectChanges();

    expect(chosen).toEqual([]);
    const text = el(fixture).textContent ?? '';
    expect(text).toContain('Jeanne Martin');
    expect(text).toContain('j***@exemple.fr');
    expect(text).toContain('invité');
    expect(el(fixture).querySelector('[data-no-show-badge]')).not.toBeNull();
    expect(text).toContain('2 commandes non retirées');

    el(fixture).querySelector<HTMLElement>('[data-particular-card]')?.click();
    expect(chosen.map((c) => c.id)).toEqual(['u1']);
  });

  it('crée une fiche sous une clé d’intention, puis la reprend par son identifiant', async () => {
    const search = vi.fn(() => Promise.resolve([card('u_other'), card('u_new')]));
    const { fixture, api, chosen } = mount({ search });
    fill(fixture);
    await fixture.componentInstance.create();

    expect(api.create).toHaveBeenCalledWith(
      { firstName: 'Jeanne', email: 'jeanne@exemple.fr', phone: '0612345612' },
      expect.any(String),
    );
    expect(search).toHaveBeenCalledWith('jeanne@exemple.fr');
    expect(chosen.map((c) => c.id)).toEqual(['u_new']);
  });

  it('crée sans e-mail ni nom de famille, puis reprend la fiche par son téléphone', async () => {
    const bare = card('u_new', { maskedEmail: '', hasEmail: false });
    const search = vi.fn(() => Promise.resolve([bare]));
    const { fixture, api, chosen } = mount({ search });
    fixture.componentInstance['firstName'].set('Jeanne');
    fixture.componentInstance['phone'].set('0612345612');
    await fixture.componentInstance.create();

    expect(api.create).toHaveBeenCalledWith(
      { firstName: 'Jeanne', phone: '0612345612' },
      expect.any(String),
    );
    expect(search).toHaveBeenCalledWith('0612345612');
    expect(chosen.map((c) => c.id)).toEqual(['u_new']);
  });

  it('envoie le nom de famille quand il est saisi', async () => {
    const { fixture, api } = mount({ search: vi.fn(() => Promise.resolve([card('u_new')])) });
    fill(fixture);
    fixture.componentInstance['lastName'].set(' Martin ');
    await fixture.componentInstance.create();
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ lastName: 'Martin' }),
      expect.any(String),
    );
  });

  it('une fiche sans e-mail le dit sur sa carte', async () => {
    const bare = card('u1', { maskedEmail: '', hasEmail: false });
    const { fixture } = mount({ search: vi.fn(() => Promise.resolve([bare])) });
    await fixture.componentInstance.search('06');
    fixture.detectChanges();
    expect(el(fixture).textContent).toContain('sans e-mail');
  });

  it('sur « contact déjà pris », dit le message et relance la recherche avec l’e-mail saisi', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { code: CONTACT_TAKEN, message: 'Cette adresse est celle de Jeanne.' },
    });
    const search = vi.fn(() => Promise.resolve([card('u1')]));
    const { fixture, chosen } = mount({ search, create: vi.fn(() => Promise.reject(refusal)) });
    fixture.componentInstance['openCreate']();
    fill(fixture);
    await fixture.componentInstance.create();
    fixture.detectChanges();

    expect(el(fixture).querySelector('[data-create-error]')?.textContent).toContain(
      'Cette adresse est celle de Jeanne.',
    );
    expect(search).toHaveBeenCalledWith('jeanne@exemple.fr');
    expect(el(fixture).querySelectorAll('[data-particular-card]').length).toBe(1);
    expect(chosen).toEqual([]);
  });
});

/** « Voir pour un client » (Réglages › Qui commande) regarde : aucune fiche ne s'y crée. */
describe('ParticularPicker — pour regarder seulement', () => {
  it('sans « Nouvelle fiche », et la fiche se nomme par le geste donné', async () => {
    const card: CounterParticularCard = {
      id: 'u_1',
      firstName: 'Jeanne',
      lastName: 'Martin',
      maskedEmail: 'j***@exemple.fr',
      maskedPhone: '',
      connectable: true,
      noShowCount: 0,
    };
    const { fixture } = mount({ search: vi.fn(() => Promise.resolve([card])) });
    fixture.componentRef.setInput('allowCreate', false);
    fixture.componentRef.setInput('chooseVerb', 'Voir pour');
    await fixture.componentInstance.search('jeanne');
    fixture.detectChanges();

    expect(el(fixture).querySelector('[data-open-create]')).toBeNull();
    expect(el(fixture).querySelector('[aria-label="Voir pour Jeanne Martin"]')).not.toBeNull();
  });
});

describe('ParticularPicker — une personne déjà nommée par un événement', () => {
  const PREFILL = {
    searches: ['0612', 'Roy'],
    firstName: 'Camille',
    lastName: 'Roy',
    email: '',
    phone: '0612',
  };

  async function open(search: Api['search']) {
    const view = mount({ search });
    view.fixture.destroy();
    const fixture = TestBed.createComponent(ParticularPicker);
    fixture.componentRef.setInput('prefill', PREFILL);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture;
  }

  it('cherche par le téléphone, puis le nom ; un résultat attend le clic', async () => {
    const search = vi.fn((q: string) => Promise.resolve(q === 'Roy' ? [card('u1')] : []));
    const fixture = await open(search);
    expect(search.mock.calls).toEqual([['0612'], ['Roy']]);
    expect(el(fixture).querySelectorAll('[data-particular-card]')).toHaveLength(1);
    expect(el(fixture).querySelector('form')).toBeNull();
  });

  it('personne ne répond : la fiche à créer s’ouvre, préremplie, et rien ne se crée seul', async () => {
    const fixture = await open(vi.fn(() => Promise.resolve([])));
    const values = [...el(fixture).querySelectorAll<HTMLInputElement>('form input')].map(
      ({ value }) => value,
    );
    expect(values).toEqual(['Camille', 'Roy', '', '0612']);
  });
});
