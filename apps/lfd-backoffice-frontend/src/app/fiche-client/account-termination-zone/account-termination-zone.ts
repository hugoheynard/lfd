import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FoldButtonComponent, FoldDangerZoneComponent, FoldInlineConfirmComponent } from 'fold-ng';

/**
 * « Résilier le compte » — dans l'onglet Danger, à côté de la suppression dont
 * elle se distingue : résilier clôt la relation avec un client qui part,
 * supprimer retire un compte créé par erreur (décidé par Hugo le 2026-12-22).
 *
 * Au téléphone, la carte d'état d'un compte actif n'est pas affichée : la mise
 * en pause, qu'elle porte ailleurs, vient ici (`pausable`).
 */
@Component({
  selector: 'app-account-termination-zone',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldDangerZoneComponent, FoldInlineConfirmComponent],
  templateUrl: './account-termination-zone.html',
  styleUrl: './account-termination-zone.scss',
})
export class AccountTerminationZone {
  /** La mise en pause s'offre-t-elle ici ? */
  readonly pausable = input(false);

  /** Coupe l'accès, réversible — derrière une confirmation. */
  readonly suspend = output<void>();
  /** Clôt la relation (terminal) — derrière une confirmation. */
  readonly terminate = output<void>();
}
