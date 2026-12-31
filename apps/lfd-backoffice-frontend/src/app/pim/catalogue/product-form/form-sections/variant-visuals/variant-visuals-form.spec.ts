import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SetVariantMediaPayload } from '@lfd/pim-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../../../notify.service';
import type { VariantOwnVisuals } from '../../../../data/models';
import { ProductHttpApi } from '../../../product-http-api';
import { ProductFormStore } from '../../product-form-store';
import { VariantVisualsForm } from './variant-visuals-form';

const url = (name: string): string => `https://media.test/${name}.jpg`;

function setup(
  own: VariantOwnVisuals,
  picked: string | undefined,
  write: (payload: SetVariantMediaPayload) => Promise<void> = async () => undefined,
) {
  const variants = signal([{ id: 'v-8', ownVisuals: own }]);
  const sent: SetVariantMediaPayload[] = [];
  const said: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ProductFormStore,
        useValue: {
          variants,
          selectedVariantId: () => 'v-8',
          productId: () => 'p-tarte',
          media: () => [
            { role: 'hero', url: url('fiche-ouverture') },
            { role: 'thumbnail', url: url('fiche-vignette') },
          ],
          setVariantVisuals: (id: string, ownVisuals: VariantOwnVisuals) =>
            variants.update((all) =>
              all.map((entry) => (entry.id === id ? { ...entry, ownVisuals } : entry)),
            ),
        },
      },
      {
        provide: ProductHttpApi,
        useValue: {
          setVariantMedia: (
            _product: string,
            _variant: string,
            payload: SetVariantMediaPayload,
          ) => {
            sent.push(payload);
            return write(payload);
          },
        },
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: () => ({
            closed: Promise.resolve(picked === undefined ? undefined : [{ url: picked }]),
          }),
        },
      },
      {
        provide: NotifyService,
        useValue: {
          success: (message: string) => said.push(`ok:${message}`),
          error: (error: unknown) => said.push(`ko:${(error as Error).message}`),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(VariantVisualsForm);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const slot = (role: string) => {
    fixture.detectChanges();
    const element = host.querySelector(`[data-variant-visual="${role}"]`);
    return {
      src: element?.querySelector('img')?.getAttribute('src') ?? '',
      text: element?.textContent ?? '',
    };
  };
  return { form: fixture.componentInstance, slot, sent, said, variants };
}

const FOLLOWS: VariantOwnVisuals = { hero: null, thumbnail: null };

describe('VariantVisualsForm', () => {
  it('montre les photos de la fiche, réduites, et le dit', () => {
    const { slot } = setup(FOLLOWS, undefined);
    expect(slot('hero').src).toMatch(/cdn-cgi\/image\/width=720,.*fiche-ouverture/u);
    expect(slot('thumbnail').text).toContain('Celle de la fiche');
  });

  it('le geste principal pose la photo aux deux usages', async () => {
    const { form, slot, sent } = setup(FOLLOWS, url('part'));
    await form['choose']('both');
    expect(sent).toEqual([{ hero: url('part'), thumbnail: url('part') }]);
    expect(slot('thumbnail').text).toContain('Propre à la déclinaison');
  });

  it('changer un usage laisse l’autre comme il est', async () => {
    const { form, sent } = setup({ hero: { url: url('a') }, thumbnail: null }, url('b'));
    await form['choose']('thumbnail');
    expect(sent).toEqual([{ hero: url('a'), thumbnail: url('b') }]);
  });

  it('reprendre celle de la fiche envoie `null` pour cet usage seul', async () => {
    const { form, sent, slot } = setup(
      { hero: { url: url('a') }, thumbnail: { url: url('a') } },
      undefined,
    );
    await form['follow']('hero');
    expect(sent).toEqual([{ hero: null, thumbnail: url('a') }]);
    expect(slot('hero').src).toContain('fiche-ouverture');
  });

  it('renoncer au dialogue n’écrit rien', async () => {
    const { form, sent } = setup(FOLLOWS, undefined);
    await form['choose']('both');
    expect(sent).toEqual([]);
  });

  it('un refus remet les photos d’avant et dit le message du serveur', async () => {
    const { form, variants, said } = setup(FOLLOWS, url('part'), async () => {
      throw new Error('La fiche est archivée.');
    });
    await form['choose']('both');
    expect(variants()[0]?.ownVisuals).toEqual(FOLLOWS);
    expect(said).toEqual(['ko:La fiche est archivée.']);
  });
});
