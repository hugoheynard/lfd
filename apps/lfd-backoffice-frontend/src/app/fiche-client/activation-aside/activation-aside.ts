import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import type { ActivationTrace } from '../../comptes-clients/admin-company';
import type { CompanyStatus } from '@lfd/contracts';

/**
 * Carte **cycle de vie du compte** du rail droit de la fiche staff.
 *
 * Pendant du rail « assistance commerciale » côté client : chaque camp a, au
 * même endroit, le geste qui fait avancer le dossier. Le client demande de
 * l'aide ; le commercial, lui, ouvre — ou rend — l'accès.
 *
 * Ce bouton vivait au fil de la fiche, entre deux sections, et se perdait dès
 * que le dossier s'allongeait — or c'est **le** geste qui clôt l'affaire. Épinglé
 * à droite, il reste visible pendant qu'on complète les pièces, et il dit
 * pourquoi il refuse : un bouton grisé muet est une impasse.
 *
 * La carte suit les **quatre** états, pas deux. Elle en connaissait deux
 * (« en attente » / « actif ») et affichait donc « Compte actif » à un compte
 * suspendu : l'écran affirmait le contraire du badge d'en-tête, et rien
 * n'offrait de rendre l'accès.
 *
 * Composant de présentation — il ne décide rien. La fiche calcule ce qui bloque
 * (le même verdict que le serveur) ; ici on ne fait que le dire.
 */
@Component({
  selector: 'app-activation-aside',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldButtonComponent, FoldIconComponent, FoldInlineConfirmComponent],
  templateUrl: './activation-aside.html',
  styleUrl: './activation-aside.scss',
})
export class ActivationAside {
  /** Où en est le compte. Les quatre états ont chacun leur mot à dire. */
  readonly status = input.required<CompanyStatus>();
  /** Le serveur accepterait-il d'activer maintenant ? */
  readonly canActivate = input.required<boolean>();
  /** Ce qui bloque, en une phrase ; vide quand rien ne bloque. */
  readonly blockedReason = input('');
  /**
   * Combien d'**empêchements** le serveur oppose — pas combien de lignes sont
   * affichées. Il comptait les étapes de la liste, condition de règlement
   * comprise : il n'atteignait donc jamais zéro, et annonçait « 1 pièce
   * manquante » devant un dossier dont seul le téléphone manquait.
   */
  readonly remaining = input(0);
  /** Qui a ouvert le compte, et quand — `null` tant qu'il ne l'a jamais été. */
  readonly activation = input<ActivationTrace | null>(null);
  /**
   * Le mode de facturation reste à choisir : le choix est projeté
   * (`[activationChoice]`) au-dessus du bouton, qui attend qu'il soit fait.
   */
  readonly modeMissing = input(false);
  /**
   * Le principal qui **porte** ce site (son nom d'usage) — vide hors site. Il
   * nomme le porteur d'une activation automatique et d'un site porté en attente.
   */
  readonly carrier = input('');
  /** Le serveur dit le site porté par un principal actif (`gate.carried`). */
  readonly carried = input(false);
  /** Le numéro de téléphone fait-il partie de ce qui bloque ? */
  readonly phoneMissing = input(false);

  readonly activate = output<void>();
  readonly reactivate = output<void>();
  /** Coupe l'accès d'un compte actif — derrière une confirmation. */
  readonly suspend = output<void>();
  /** Clôt la relation (terminal) — derrière une confirmation. */
  readonly terminate = output<void>();

  protected readonly pending = computed(() => this.status() === 'pending');
  protected readonly activatable = computed(() => this.canActivate() && !this.modeMissing());
  protected readonly suspended = computed(() => this.status() === 'suspended');
  protected readonly terminated = computed(() => this.status() === 'terminated');

  /**
   * « 3 points à régler » — le décompte fait plus pression qu'une liste. « Pièce »
   * serait faux : un numéro de téléphone manquant n'est pas une pièce du dossier.
   */
  protected readonly remainingLabel = computed(() => {
    const count = this.remaining();
    return count === 1 ? '1 point à régler' : `${count} points à régler`;
  });

  /**
   * « Porté par Hôtels Alpins : il ne manque qu'un clic pour l'activer » — un
   * site porté en attente n'a rien d'autre à fournir qu'un numéro, et le dire
   * évite de chercher une pièce qui n'existe pas. Vide hors de ce cas.
   */
  protected readonly carriedHint = computed(() => {
    if (!this.pending() || !this.carried()) {
      return '';
    }
    const who = this.carrier() === '' ? 'Porté par son principal' : `Porté par ${this.carrier()}`;
    return this.phoneMissing()
      ? `${who} : il ne manque qu'un numéro de téléphone pour l'activer.`
      : `${who} : il ne manque qu'un clic pour l'activer.`;
  });

  /**
   * « Ouvert par Camille Rousseau (commercial), le 12/08/2026 » — ou la date
   * seule, ou rien.
   *
   * Une trace incomplète vaut mieux qu'une trace inventée : quand l'annuaire ne
   * connaissait pas l'agent, on ne colle pas son identifiant technique au milieu
   * d'une phrase. Le `sub` reste en base pour qui enquête.
   */
  protected readonly activationLabel = computed(() => {
    const trace = this.activation();
    if (trace === null) {
      return '';
    }
    const date = new Date(trace.at).toLocaleDateString('fr-FR');
    const name = trace.by?.name ?? '';
    if (trace.mode === 'carried') {
      return carriedLabel(date, this.carrier(), name);
    }
    if (name === '') {
      return `Ouvert le ${date}.`;
    }
    const role = trace.by?.role ?? '';
    const who = role === '' ? name : `${name} (${role})`;
    return `Ouvert par ${who}, le ${date}.`;
  });
}

/**
 * « Activé automatiquement le 12/08/2026 — porté par Hôtels Alpins (geste de
 * Camille Rousseau). » Ce qui manque se tait plutôt que de s'inventer.
 */
function carriedLabel(date: string, carrier: string, author: string): string {
  const by = carrier === '' ? '' : ` — porté par ${carrier}`;
  const gesture = author === '' ? '' : ` (geste de ${author})`;
  return `Activé automatiquement le ${date}${by}${gesture}.`;
}
