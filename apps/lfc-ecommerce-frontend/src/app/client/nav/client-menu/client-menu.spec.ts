import { By } from '@angular/platform-browser';
import { FoldListboxComponent } from 'fold-ng';
import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PERSONAL_WORKSPACE, type CompanyView, type ProfileView } from '@lfd/contracts';
import { afterEach, vi } from 'vitest';

import { AccountService } from '../../../account/account.service';
import { AuthFacade } from '../../../auth/auth.facade';
import {
  provideWorkspace,
  workspaceDouble,
  type WorkspaceDouble,
} from '../../client-workspace.fixture';
import { ClientWorkspaceSwitch } from '../../client-workspace-switch.service';
import { FR } from '../../copy/fr';
import { PROFILE, TOMMEUSES } from '../../mon-compte/account.fixture';
import { ClientNav } from '../client-nav.service';
import { ClientMenu } from './client-menu';

interface Wire {
  profile: WritableSignal<ProfileView | null>;
  /** Chaque sortie du menu et chaque ouverture du profil, dans l'ordre où elles arrivent. */
  events: string[];
  logouts: number;
  workspace: WorkspaceDouble;
}

let wire: Wire;

function boot(
  profile: ProfileView | null = PROFILE,
  companies: readonly CompanyView[] = [],
): ComponentFixture<ClientMenu> {
  wire = {
    profile: signal(profile),
    events: [],
    logouts: 0,
    workspace: workspaceDouble(PERSONAL_WORKSPACE, companies),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ClientMenu],
    providers: [
      provideRouter([]),
      {
        provide: AuthFacade,
        useValue: {
          isAuthenticated: () => true,
          logout: (): void => {
            wire.logouts += 1;
          },
        },
      },
      { provide: AccountService, useValue: { profile: wire.profile } },
      // Les destinations ont leur propre suite : ici, aucune.
      { provide: ClientNav, useValue: { items: signal([]), current: signal('') } },
      provideWorkspace(wire.workspace),
      // La navigation de la bascule a sa propre suite : ici, on vérifie que le
      // menu la déclenche, et le choix arrive à l'espace par elle.
      {
        provide: ClientWorkspaceSwitch,
        useValue: {
          switchTo: (value: string): Promise<void> => {
            wire.workspace.choose(value);
            return Promise.resolve();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ClientMenu);
  fixture.componentRef.setInput('open', true);
  fixture.componentInstance.closed.subscribe(() => wire.events.push('closed'));
  fixture.detectChanges();
  return fixture;
}

const button = (fixture: ComponentFixture<ClientMenu>, text: string): HTMLButtonElement => {
  const found = Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.foot button'),
  ).find((b) => b.textContent?.trim() === text);
  if (!found) {
    throw new Error(`Pas de bouton « ${text} ».`);
  }
  return found;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ClientMenu', () => {
  /**
   * 🔴 « Mon profil » EST UNE DESTINATION depuis le 2026-09-22 : il n'ouvre plus
   * de dialogue par-dessus un `<dialog>` modal, donc il n'y a plus d'ordre à
   * orchestrer — `go` ferme le menu puis navigue, comme toute autre entrée
   * (`le-profil-et-l-ouverture-de-compte-pro.md`, « La page `/mon-profil` »).
   */
  it('« Mon profil » ferme le menu et mène à `/mon-profil`', async () => {
    const fixture = boot();
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    button(fixture, FR.chrome.myProfile).click();
    await fixture.whenStable();

    expect(wire.events).toEqual(['closed']);
    expect(go.mock.calls[0]?.[0]).toBe('/mon-profil');
  });

  it('« Se déconnecter » ferme le menu et appelle la sortie', () => {
    const fixture = boot();

    button(fixture, FR.nav.logout).click();

    expect(wire.events).toEqual(['closed']);
    expect(wire.logouts).toBe(1);
  });
});

/** Plan espace de travail, D8 : le même sélecteur qu'au bureau. */
describe('ClientMenu — le sélecteur d’espace', () => {
  const MAISON_A: CompanyView = { ...TOMMEUSES, id: 'cmp_a', enseigne: 'Maison A' };
  const listbox = (
    fixture: ComponentFixture<ClientMenu>,
  ): FoldListboxComponent<string> | undefined =>
    fixture.debugElement.query(By.directive(FoldListboxComponent))?.componentInstance as
      FoldListboxComponent<string> | undefined;

  it('sans société, aucun sélecteur', () => {
    const fixture = boot();
    expect((fixture.nativeElement as HTMLElement).querySelector('.spaces')).toBeNull();
  });

  /** Une liste déroulante, plus des boutons empilés (Hugo, 2026-10-27). */
  it('« Perso » puis la société, dans une liste qui montre l’espace en cours', () => {
    const fixture = boot(PROFILE, [MAISON_A]);

    expect((listbox(fixture)?.options() ?? []).map((o) => o.label)).toEqual([
      FR.chrome.workspacePersonal,
      'Maison A',
    ]);
    expect(listbox(fixture)?.value()).toBe(wire.workspace.current());
  });

  it('choisir la société dans la liste bascule', () => {
    const fixture = boot(PROFILE, [MAISON_A]);

    listbox(fixture)?.selectionChange.emit('cmp_a');
    fixture.detectChanges();

    expect(wire.workspace.chosen).toEqual(['cmp_a']);
  });
});
