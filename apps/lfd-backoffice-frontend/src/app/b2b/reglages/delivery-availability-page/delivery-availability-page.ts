import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { DeliveryAvailabilityView, WindowMode } from '@lfd/contracts';
import type { DeliveryAvailabilityPatch } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldsetComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryAvailabilityService } from '../delivery-availability.service';
import { DeliveryZonesSection } from '../delivery-zones-section/delivery-zones-section';

type LoadState = 'loading' | 'ready' | 'error';

/** Le mode et les marges, tels qu'on les règle avant d'enregistrer. */
interface Availability {
  readonly windowMode: WindowMode;
  /** Marge de livraison (colisage + chargement), en minutes ; `null` = non réglée. */
  readonly deliveryMarginMinutes: number | null;
  /** Marge de retrait (colisage seul), en minutes ; `null` = non réglée. */
  readonly pickupMarginMinutes: number | null;
}

/** Une marge du plan de production par vagues : un jour au plus (§7.3). */
type MarginKey = 'deliveryMarginMinutes' | 'pickupMarginMinutes';

/** Créneau ou échéance (CA-D2) — les deux segments du réglage. */
const WINDOW_MODE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'slot', label: 'Créneau' },
  { value: 'deadline', label: 'Échéance' },
];

/** Ce que chaque mode demande au client, dit sous le choix. */
const WINDOW_MODE_HINTS: Readonly<Record<WindowMode, string>> = {
  slot: 'Le client donne un début et une fin : « entre 7 h et 8 h ».',
  deadline:
    'Le client ne donne qu’une heure limite : « avant 6 h ». La tournée part aussi tôt qu’il le faut pour la tenir.',
};

/**
 * **Livraison** — Réglages › Livraison › Zones : comment une livraison se
 * demande, avec quelles marges, et ce qu'elle coûte selon le code postal.
 *
 * À quelles clientèles elle est proposée (④) se règle dans « Qui commande »,
 * son seul endroit (`documentation/commandes/passation/qui-commande.md`,
 * § 3.4) : la page en dit l'état et y renvoie. Le reste pose un BROUILLON ;
 * seul « Enregistrer » écrit. L'écran ne décide rien : il pose le réglage.
 */
@Component({
  selector: 'app-delivery-availability-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveryZonesSection,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldsetComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  templateUrl: './delivery-availability-page.html',
  styleUrl: './delivery-availability-page.scss',
})
export class DeliveryAvailabilityPage {
  private readonly service = inject(DeliveryAvailabilityService);
  private readonly permissions = inject(PermissionsStore);

  /**
   * Deux droits sur une page (2026-10-10) : la carte de disponibilité ne se
   * lit qu'avec `delivery_availability`, les zones avec `delivery_fee`. Sans
   * la lecture, la carte n'est pas chargée — le serveur la refuserait.
   */
  protected readonly canReadAvailability = computed(() =>
    this.permissions.can('delivery_availability:read'),
  );
  protected readonly canWriteAvailability = computed(() =>
    this.permissions.can('delivery_availability:write'),
  );

  protected readonly state = signal<LoadState>('loading');
  /** Le réglage tel que le serveur le tient. */
  protected readonly settings = signal<DeliveryAvailabilityView | null>(null);
  /** Les cases telles qu'elles sont cochées, enregistrées ou non. */
  protected readonly draft = signal<Availability | null>(null);
  protected readonly saving = signal(false);
  protected readonly windowModeOptions = WINDOW_MODE_OPTIONS;
  /** Le dernier refus, en clair ; `null` quand le dernier envoi a abouti. */
  protected readonly failure = signal<string | null>(null);

  /** Quelque chose à enregistrer : le brouillon diffère du réglage servi. */
  protected readonly dirty = computed(() => this.patch() !== null);

  /** L'état de ④, en une ligne : la page le dit, « Qui commande » le règle. */
  protected readonly audiencesLine = computed(() => {
    const saved = this.settings();
    if (saved === null) {
      return '';
    }
    const word = (open: boolean): string => (open ? 'ouverte' : 'fermée');
    return `Livraison aux pros : ${word(saved.openToB2b)} · aux particuliers : ${word(saved.openToB2c)}.`;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.canReadAvailability()) {
      this.state.set('ready');
      return;
    }
    this.state.set('loading');
    try {
      this.receive(await this.service.read());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** L'aide sous le choix créneau / échéance : ce que le mode demande au client. */
  protected windowModeHint(mode: WindowMode): string {
    return WINDOW_MODE_HINTS[mode];
  }

  /**
   * Créneau ou échéance, sans rien écrire. Le segment rend une chaîne : on ne
   * garde que les deux valeurs du contrat.
   */
  protected setWindowMode(value: string): void {
    const draft = this.draft();
    if (draft === null || (value !== 'slot' && value !== 'deadline')) {
      return;
    }
    this.draft.set({ ...draft, windowMode: value });
  }

  /**
   * Une marge, sans rien écrire. Un champ vidé vaut `null` : la marge n'est
   * plus réglée, et la fiche retombe sur une seule échéance « la journée ».
   */
  protected setMargin(key: MarginKey, value: number | null): void {
    const draft = this.draft();
    if (draft === null) {
      return;
    }
    this.draft.set({ ...draft, [key]: value });
  }

  /** Revient au réglage servi. */
  protected reset(): void {
    const saved = this.settings();
    if (saved !== null) {
      this.draft.set(availabilityOf(saved));
    }
    this.failure.set(null);
  }

  /**
   * Envoie ce qui a changé, et seulement ça, puis relit. Un refus laisse le
   * brouillon en place : ce qui a été coché reste à l'écran, avec la raison.
   */
  protected async save(): Promise<void> {
    const patch = this.patch();
    if (patch === null || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.failure.set(null);
    try {
      await this.service.update(patch);
      this.receive(await this.service.read());
    } catch (error) {
      this.failure.set(
        httpErrorMessage(error, "Le réglage de livraison n'a pas pu être enregistré."),
      );
    } finally {
      this.saving.set(false);
    }
  }

  /** Le patch du brouillon : les cases qui diffèrent du serveur, ou `null`. */
  private patch(): DeliveryAvailabilityPatch | null {
    const saved = this.settings();
    const draft = this.draft();
    if (saved === null || draft === null) {
      return null;
    }
    const servedDraft = availabilityOf(saved);
    const patch: {
      windowMode?: WindowMode;
      deliveryMarginMinutes?: number | null;
      pickupMarginMinutes?: number | null;
    } = {};
    if (draft.deliveryMarginMinutes !== servedDraft.deliveryMarginMinutes) {
      patch.deliveryMarginMinutes = draft.deliveryMarginMinutes;
    }
    if (draft.pickupMarginMinutes !== servedDraft.pickupMarginMinutes) {
      patch.pickupMarginMinutes = draft.pickupMarginMinutes;
    }
    if (draft.windowMode !== saved.windowMode) {
      patch.windowMode = draft.windowMode;
    }
    return Object.keys(patch).length === 0 ? null : patch;
  }

  private receive(view: DeliveryAvailabilityView): void {
    this.settings.set(view);
    this.draft.set(availabilityOf(view));
  }
}

function availabilityOf(view: DeliveryAvailabilityView): Availability {
  return {
    windowMode: view.windowMode,
    deliveryMarginMinutes: view.deliveryMarginMinutes ?? null,
    pickupMarginMinutes: view.pickupMarginMinutes ?? null,
  };
}
