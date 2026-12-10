import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CompanyStatus } from '@lfd/contracts';

import { ActivationAside } from '../activation-aside/activation-aside';
import type { ActivationTrace } from '../../comptes-clients/admin-company';

interface Rendered {
  readonly host: HTMLElement;
  readonly button: HTMLButtonElement;
  readonly activations: number[];
  readonly reactivations: number[];
}

function render(options: {
  readonly status: CompanyStatus;
  readonly canActivate?: boolean;
  readonly blockedReason?: string;
  readonly remaining?: number;
  readonly activation?: ActivationTrace | null;
  readonly modeMissing?: boolean;
  readonly carrier?: string;
  readonly carried?: boolean;
  readonly phoneMissing?: boolean;
}): Rendered {
  const fixture = TestBed.createComponent(ActivationAside);
  fixture.componentRef.setInput('status', options.status);
  fixture.componentRef.setInput('canActivate', options.canActivate ?? false);
  fixture.componentRef.setInput('blockedReason', options.blockedReason ?? '');
  fixture.componentRef.setInput('remaining', options.remaining ?? 0);
  fixture.componentRef.setInput('activation', options.activation ?? null);
  fixture.componentRef.setInput('modeMissing', options.modeMissing ?? false);
  fixture.componentRef.setInput('carrier', options.carrier ?? '');
  fixture.componentRef.setInput('carried', options.carried ?? false);
  fixture.componentRef.setInput('phoneMissing', options.phoneMissing ?? false);
  const activations: number[] = [];
  const reactivations: number[] = [];
  fixture.componentInstance.activate.subscribe(() => activations.push(1));
  fixture.componentInstance.reactivate.subscribe(() => reactivations.push(1));
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return {
    host,
    button: host.querySelector('button') as HTMLButtonElement,
    activations,
    reactivations,
  };
}

describe('rail Activation du compte', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('DIT pourquoi il refuse, au lieu de griser en silence', () => {
    // Un bouton grisé muet est une impasse : on ne sait pas quoi corriger.
    const { host, button } = render({
      status: 'pending',
      blockedReason: 'Aucun interlocuteur joignable : renseignez au moins un numéro de téléphone.',
      remaining: 2,
    });

    expect(button.disabled).toBe(true);
    expect(host.textContent).toContain('Aucun interlocuteur joignable');
    expect(host.textContent).toContain('2 points à régler');
  });

  it('accorde le singulier quand il ne reste qu’un point', () => {
    const { host } = render({ status: 'pending', remaining: 1 });

    expect(host.textContent).toContain('1 point à régler');
    expect(host.textContent).not.toContain('1 points');
  });

  it('attend le choix du mode de facturation, et le dit', () => {
    const { host, button } = render({ status: 'pending', canActivate: true, modeMissing: true });

    expect(button.disabled).toBe(true);
    expect(host.querySelector('[data-activation-mode-missing]')?.textContent).toContain(
      'Choisissez le mode de facturation pour activer le compte.',
    );
  });

  it('active en un clic quand le dossier est complet', () => {
    const { button, activations } = render({ status: 'pending', canActivate: true });

    expect(button.disabled).toBe(false);
    button.click();

    expect(activations).toHaveLength(1);
  });

  it("n'offre AUCUNE activation sur un compte déjà actif", () => {
    // Le geste n'a plus de sens : le montrer grisé ferait douter du statut.
    const { host } = render({ status: 'active' });

    expect(host.textContent).not.toContain('Activer le compte');
    expect(host.textContent).toContain('Compte actif');
  });

  it('NOMME qui a ouvert le compte, et quand', () => {
    // Ouvrir la commande à un client est un engagement : « un membre du staff »
    // n'engage personne. La trace dit qui, à quel titre, ce jour-là.
    const { host } = render({
      status: 'active',
      activation: {
        at: '2026-08-12T09:50:00.000Z',
        by: { name: 'Camille Rousseau', role: 'commercial' },
      },
    });

    expect(host.textContent).toContain('Ouvert par Camille Rousseau (commercial), le 12/08/2026');
  });

  it('dit une activation automatique, son porteur et le geste qui l’a permise', () => {
    const { host } = render({
      status: 'active',
      carrier: 'Hôtels Alpins',
      activation: {
        at: '2026-08-12T09:00:00.000Z',
        by: { name: 'Camille Rousseau', role: 'commercial' },
        mode: 'carried',
      },
    });
    expect(host.querySelector('.trace')?.textContent?.trim()).toBe(
      'Activé automatiquement le 12/08/2026 — porté par Hôtels Alpins (geste de Camille Rousseau).',
    );
  });

  it('dit qu’un site porté en attente n’attend que son téléphone', () => {
    const { host, button } = render({
      status: 'pending',
      carrier: 'Hôtels Alpins',
      carried: true,
      phoneMissing: true,
      blockedReason: 'Il manque un numéro de téléphone.',
    });
    expect(button.textContent).toContain('Activer');
    expect(host.querySelector('[data-activation-carried]')?.textContent?.trim()).toBe(
      "Porté par Hôtels Alpins : il ne manque qu'un numéro de téléphone pour l'activer.",
    );
  });

  it('dit qu’un site porté complet n’attend qu’un clic', () => {
    const { host } = render({
      status: 'pending',
      canActivate: true,
      carrier: 'Hôtels Alpins',
      carried: true,
    });
    expect(host.querySelector('[data-activation-carried]')?.textContent?.trim()).toBe(
      "Porté par Hôtels Alpins : il ne manque qu'un clic pour l'activer.",
    );
  });

  it("se contente de la date quand l'annuaire ne connaissait pas l'agent", () => {
    // Une trace incomplète vaut mieux qu'une trace inventée — et un `sub`
    // technique au milieu d'une phrase n'apprend rien à personne.
    const { host } = render({
      status: 'active',
      activation: { at: '2026-08-12T09:50:00.000Z', by: null },
    });

    expect(host.textContent).toContain('Ouvert le 12/08/2026');
  });

  it('ne dit PAS « actif » d’un compte suspendu, et rend l’accès en un clic', () => {
    // Le rail affichait « Compte actif » à un compte suspendu : il contredisait
    // le badge d'en-tête, et rien n'offrait de rouvrir.
    const { host, button, reactivations } = render({ status: 'suspended' });

    expect(host.textContent).toContain('Compte suspendu');
    expect(host.textContent).not.toContain('Compte actif');
    button.click();

    expect(reactivations).toHaveLength(1);
  });

  it('dit la fin de la relation sur un compte résilié', () => {
    const { host } = render({ status: 'terminated' });

    expect(host.querySelector('button')).toBeNull();
    expect(host.textContent).toContain('Compte résilié');
  });

  it('offre « Mettre en pause » et « Résilier » sur un compte actif', () => {
    const { host } = render({ status: 'active' });
    const labels = [...host.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Mettre en pause', 'Résilier le compte']);
  });

  it('offre « Réactiver » et « Résilier » sur un compte suspendu : une suspension est toujours humaine', () => {
    const { host } = render({ status: 'suspended' });
    const labels = [...host.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Réactiver le compte', 'Résilier le compte']);
  });

  it("n'offre aucun geste sur un compte résilié", () => {
    const { host } = render({ status: 'terminated' });
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });
});
