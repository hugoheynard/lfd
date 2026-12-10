import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FoldBadgeComponent, FoldIconComponent, type FoldBadgeVariant } from 'fold-ng';
import { type AdminKbisView } from '@lfd/contracts';
import { kbisAgeOf } from '@lfd/backoffice-contracts';

import { kbisAgeNote, kbisAgeShortNote, kbisAgeTone } from '../kbis-age-wording';

/**
 * La case « KBIS » de la liste des comptes : absent, déposé, ou certifié — et,
 * pour un certifié, son âge. Le fond de la case prend le ton de l'âge, et la
 * mention écrite le dit en clair : la couleur n'est jamais le seul signal.
 *
 * Un sous-compte qui suit la facturation de son principal n'a pas de KBIS à
 * fournir (sous-comptes §2.1 bis) : le rond barré « non concerné » plutôt
 * qu'un « Absent » qui inviterait à le réclamer (décidé par Hugo le 2026-12-10).
 */
@Component({
  selector: 'app-kbis-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldIconComponent],
  templateUrl: './kbis-cell.html',
  styleUrl: './kbis-cell.scss',
  host: {
    '[attr.data-tone]': 'tone()',
    '[attr.title]': 'ageNote()',
  },
})
export class KbisCell {
  readonly kbis = input.required<AdminKbisView | null>();
  /** Le jour de l'écran (AAAA-MM-JJ), calculé une fois par la page. */
  readonly today = input.required<string>();
  /** Vrai quand l'identité légale est portée par le compte principal. */
  readonly carried = input(false);

  protected readonly badge = computed((): { label: string; variant: FoldBadgeVariant } => {
    const kbis = this.kbis();
    if (kbis === null) {
      return { label: 'Absent', variant: 'neutral' };
    }
    return kbis.certified
      ? { label: 'Certifié', variant: 'success' }
      : { label: 'Déposé', variant: 'info' };
  });

  /** L'âge ne se lit que sur un extrait certifié : c'est lui qui engage. */
  private readonly age = computed(() => {
    const kbis = this.kbis();
    return kbis === null || !kbis.certified ? null : kbisAgeOf(kbis.issuedOn, this.today());
  });

  protected readonly ageNote = computed(() => {
    if (this.carried()) {
      return null;
    }
    const age = this.age();
    return age === null ? null : kbisAgeNote(age);
  });

  /** Ce que la case écrit : la forme courte, la phrase entière en `title`. */
  protected readonly ageShort = computed(() => {
    const age = this.age();
    return this.carried() || age === null ? null : kbisAgeShortNote(age);
  });

  protected readonly tone = computed(() => {
    if (this.carried()) {
      return null;
    }
    const age = this.age();
    return age === null ? null : kbisAgeTone(age);
  });
}
