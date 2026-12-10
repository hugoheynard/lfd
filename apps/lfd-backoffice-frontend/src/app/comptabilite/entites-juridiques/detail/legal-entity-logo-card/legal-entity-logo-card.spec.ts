import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldFileDropzoneComponent } from 'fold-ng';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LegalEntitiesService } from '../../../legal-entities.service';
import { LegalEntityLogoCard } from './legal-entity-logo-card';

/**
 * Ce que ces cas tiennent : la carte ne propose ses gestes qu'à qui peut
 * écrire, elle décrit le geste sans l'exécuter (la page relit), et la vignette
 * ne se charge qu'une fois par état — un effet qui dépendrait de la vignette
 * relancerait le GET en boucle.
 */
interface Wire {
  logoReads: number;
  uploads: { id: string; file: File }[];
  removed: string[];
  saved: { action: () => Promise<unknown>; said: string }[];
}

let wire: Wire;
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

async function boot(
  inputs: { hasLogo?: boolean; canWrite?: boolean } = {},
): Promise<ComponentFixture<LegalEntityLogoCard>> {
  wire = { logoReads: 0, uploads: [], removed: [], saved: [] };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [LegalEntityLogoCard],
    providers: [
      {
        provide: LegalEntitiesService,
        useValue: {
          logo: (): Promise<Blob> => {
            wire.logoReads += 1;
            return Promise.resolve(new Blob(['png']));
          },
          setLogo: (id: string, file: File): Promise<void> => {
            wire.uploads.push({ id, file });
            return Promise.resolve();
          },
          removeLogo: (id: string): Promise<void> => {
            wire.removed.push(id);
            return Promise.resolve();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(LegalEntityLogoCard);
  fixture.componentRef.setInput('entityId', 'le1');
  fixture.componentRef.setInput('hasLogo', inputs.hasLogo ?? false);
  fixture.componentRef.setInput('canWrite', inputs.canWrite ?? true);
  fixture.componentInstance.saved.subscribe((request) => wire.saved.push(request));
  for (let round = 0; round < 3; round += 1) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture;
}

const root = (fixture: ComponentFixture<LegalEntityLogoCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const removeButton = (fixture: ComponentFixture<LegalEntityLogoCard>): HTMLButtonElement | null =>
  [...root(fixture).querySelectorAll<HTMLButtonElement>('button')].find(
    (node) => (node.textContent ?? '').trim() === 'Retirer',
  ) ?? null;

describe('LegalEntityLogoCard', () => {
  beforeEach(() => {
    URL.createObjectURL = (): string => 'blob:logo';
    URL.revokeObjectURL = (): void => undefined;
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  });

  it('sans logo : aucun GET, le cadre le dit, et l’absence est signalée', async () => {
    const fixture = await boot();

    expect(wire.logoReads).toBe(0);
    expect(root(fixture).textContent).toContain('Aucun logo');
    expect(root(fixture).textContent).toContain('en-tête vide');
    expect(removeButton(fixture)).toBeNull();
  });

  it('avec logo : la vignette n’est demandée qu’une fois', async () => {
    const fixture = await boot({ hasLogo: true });

    expect(wire.logoReads).toBe(1);
    expect(root(fixture).querySelector('img')?.getAttribute('src')).toBe('blob:logo');
  });

  it('déposer un fichier décrit le geste ; c’est la page qui l’exécute', async () => {
    const fixture = await boot();
    const file = new File(['png'], 'logo.png', { type: 'image/png' });

    fixture.debugElement
      .query(By.directive(FoldFileDropzoneComponent))
      .triggerEventHandler('filesPicked', [file]);

    expect(wire.uploads).toEqual([]);
    await wire.saved[0]?.action();
    expect(wire.uploads).toEqual([{ id: 'le1', file }]);
    expect(wire.saved[0]?.said).toContain('Logo attaché');
  });

  it('retirer passe par la page', async () => {
    const fixture = await boot({ hasLogo: true });

    removeButton(fixture)?.click();
    await wire.saved[0]?.action();

    expect(wire.removed).toEqual(['le1']);
  });

  it('sans le droit d’écrire : le logo se voit, aucun geste ne s’offre', async () => {
    const fixture = await boot({ hasLogo: true, canWrite: false });

    expect(root(fixture).querySelector('img')).not.toBeNull();
    expect(root(fixture).querySelector('fold-file-dropzone')).toBeNull();
    expect(removeButton(fixture)).toBeNull();
  });
});
