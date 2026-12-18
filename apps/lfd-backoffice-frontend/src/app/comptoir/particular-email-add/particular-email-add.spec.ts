import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { CounterParticularCard } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { CounterParticularsService } from '../counter-particulars.service';
import { ParticularEmailAdd } from './particular-email-add';

const BARE: CounterParticularCard = {
  id: 'u1',
  firstName: 'Jeanne',
  lastName: '',
  maskedEmail: '',
  hasEmail: false,
  maskedPhone: '06 •• •• •• 12',
  connectable: false,
  noShowCount: 0,
};

function mount(
  addEmail: () => Promise<void>,
  search = vi.fn((): Promise<CounterParticularCard[]> => Promise.resolve([])),
) {
  const add = vi.fn(addEmail);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: CounterParticularsService, useValue: { addEmail: add, search } }],
  });
  const fixture: ComponentFixture<ParticularEmailAdd> = TestBed.createComponent(ParticularEmailAdd);
  fixture.componentRef.setInput('person', BARE);
  const added: CounterParticularCard[] = [];
  fixture.componentInstance.added.subscribe((card) => added.push(card));
  fixture.detectChanges();
  return { fixture, add, search, added };
}

describe('ParticularEmailAdd — ajouter l’e-mail d’une fiche qui n’en a pas', () => {
  it('dit que la fiche est sans e-mail, et propose de l’ajouter', () => {
    const { fixture } = mount(() => Promise.resolve());
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-without-email]')?.textContent).toContain('sans e-mail');
    expect(el.querySelector('[data-open-email]')).not.toBeNull();
  });

  it('pose l’adresse sous une clé d’intention, puis rend la fiche relue', async () => {
    const reread = { ...BARE, hasEmail: true, maskedEmail: 'j***@exemple.fr' };
    const { fixture, add, added } = mount(
      () => Promise.resolve(),
      vi.fn(() => Promise.resolve([reread])),
    );
    fixture.componentInstance['email'].set(' jeanne@exemple.fr ');
    await fixture.componentInstance.save();
    expect(add).toHaveBeenCalledWith('u1', 'jeanne@exemple.fr', expect.any(String));
    expect(added).toEqual([reread]);
  });

  it('affiche le refus du serveur avec sa phrase', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { message: 'Cette adresse est déjà celle d’une autre fiche.' },
    });
    const { fixture, added } = mount(() => Promise.reject(refusal));
    fixture.componentInstance['open'].set(true);
    fixture.componentInstance['email'].set('pris@exemple.fr');
    await fixture.componentInstance.save();
    fixture.detectChanges();
    expect(added).toEqual([]);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-email-error]')?.textContent,
    ).toContain('déjà celle d’une autre fiche');
  });
});
