import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  DeliveryWindowSource,
  DeliveryZoneView,
  DeliveryZoneWindowRulePayload,
  Weekday,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelHeaderComponent,
  FoldPanelHostService,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { DeliveryZonesService } from '../../delivery-zones.service';
import { WEEKDAY_CHOICES, weekdayLabel } from '../../weekday-choices';
import {
  ZoneWindowRulePanel,
  type ZoneWindowRulePanelData,
} from '../zone-window-rule-panel/zone-window-rule-panel';
import { dialogSide } from '../delivery-audiences';
import { previewZoneWindows } from '../zone-windows-preview';

/** Ce qu'on ouvre : la zone, et si l'on peut en changer la grille. */
export interface ZoneWindowsPanelData {
  readonly zone: DeliveryZoneView;
  readonly canWrite: boolean;
}

type LoadState = 'loading' | 'ready' | 'error';

/** Une règle à l'écran : la charge et un identifiant local, que le `PUT` ne prend pas. */
interface DraftRule extends DeliveryZoneWindowRulePayload {
  readonly key: number;
}

const SOURCE_OPTIONS: readonly { readonly value: DeliveryWindowSource; readonly label: string }[] =
  [
    { value: 'commercial', label: 'Du commercial' },
    { value: 'generated', label: 'Générées' },
  ];

/**
 * **Les fenêtres de livraison d'une zone** (plan `plan-fenetres-par-zone.md`,
 * § 3.5) : leur source — inscrites par le commercial sur chaque adresse, ou
 * générées par la grille de la zone — et la grille elle-même, avec l'aperçu
 * de ses deux rendus pour un jour.
 *
 * La grille s'enregistre **en bloc**, source comprise : le serveur juge le
 * chevauchement sur l'ensemble, et ses refus (chevauchement, zone générée sans
 * règle, plage ou pas invalides) restent dans le panneau.
 *
 * Repasser en « du commercial » n'efface aucune règle (D3) : elles sont
 * envoyées telles quelles, et le panneau le dit.
 */
@Component({
  selector: 'app-zone-windows-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './zone-windows-panel.html',
  styleUrl: './zone-windows-panel.scss',
})
export class ZoneWindowsPanel {
  private readonly zones = inject(DeliveryZonesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject(FoldPanelRef<boolean>);

  readonly data = input<ZoneWindowsPanelData | undefined>(undefined);

  protected readonly sourceOptions = SOURCE_OPTIONS;
  protected readonly dayOptions = WEEKDAY_CHOICES;

  protected readonly state = signal<LoadState>('loading');
  protected readonly source = signal<DeliveryWindowSource>('commercial');
  protected readonly rules = signal<readonly DraftRule[]>([]);
  protected readonly dirty = signal(false);
  protected readonly saving = signal(false);
  /** Le refus du serveur, en clair, DANS le panneau — un toast partirait trop vite. */
  protected readonly refusal = signal<string | null>(null);
  protected readonly pendingRemove = signal<number | null>(null);
  protected readonly previewDay = signal<Weekday>('mon');

  private nextKey = 0;

  protected readonly canWrite = computed(() => this.data()?.canWrite ?? false);
  protected readonly zoneName = computed(() => {
    const zone = this.data()?.zone;
    if (zone === undefined) {
      return '';
    }
    return zone.label.trim() === '' ? zone.postalPrefixes.join(', ') : zone.label;
  });
  protected readonly generated = computed(() => this.source() === 'generated');

  /** L'aperçu du jour choisi, dérivé de ce qui est À L'ÉCRAN — pas de ce qui est en base. */
  protected readonly preview = computed(() => previewZoneWindows(this.rules(), this.previewDay()));

  constructor() {
    effect(() => {
      const zone = this.data()?.zone;
      if (zone !== undefined) {
        untracked(() => void this.load(zone.id));
      }
    });
  }

  protected async load(id: string): Promise<void> {
    this.state.set('loading');
    this.refusal.set(null);
    try {
      const view = await this.zones.windows(id);
      this.source.set(view.source);
      this.rules.set(view.rules.map((rule) => this.draft(rule)));
      this.dirty.set(false);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected reload(): void {
    const zone = this.data()?.zone;
    if (zone !== undefined) {
      void this.load(zone.id);
    }
  }

  protected setSource(source: DeliveryWindowSource): void {
    if (source !== this.source()) {
      this.source.set(source);
      this.touch();
    }
  }

  protected label(rule: DraftRule): string {
    return weekdayLabel(rule.weekday);
  }

  /** « 3 créneaux de 60 min » — le compte dérivé, jamais saisi. */
  protected countOf(rule: DraftRule): string {
    const count = previewZoneWindows([rule], rule.weekday ?? 'mon').slots.length;
    return `${String(count)} créneau${count > 1 ? 'x' : ''} de ${String(rule.slotMinutes)} min`;
  }

  protected async addRule(): Promise<void> {
    const payload = await this.openRule({ rule: null });
    if (payload !== undefined) {
      this.rules.update((current) => [...current, this.draft(payload)]);
      this.touch();
    }
  }

  protected async editRule(rule: DraftRule): Promise<void> {
    const payload = await this.openRule({ rule: withoutKey(rule) });
    if (payload !== undefined) {
      this.rules.update((current) =>
        current.map((candidate) =>
          candidate.key === rule.key ? { ...payload, key: rule.key } : candidate,
        ),
      );
      this.touch();
    }
  }

  protected askRemove(rule: DraftRule): void {
    this.pendingRemove.set(rule.key);
  }

  protected cancelRemove(): void {
    this.pendingRemove.set(null);
  }

  protected removeRule(rule: DraftRule): void {
    this.rules.update((current) => current.filter((candidate) => candidate.key !== rule.key));
    this.pendingRemove.set(null);
    this.touch();
  }

  /** Enregistre la source et TOUTES les règles d'un bloc — y compris en « du commercial » (D3). */
  protected async save(): Promise<void> {
    const zone = this.data()?.zone;
    if (zone === undefined || this.saving() || !this.dirty()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.zones.saveWindows(zone.id, {
        source: this.source(),
        rules: this.rules().map(withoutKey),
      });
      this.notify.success('Fenêtres de la zone enregistrées.');
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(
        httpErrorMessage(error, "Les fenêtres de la zone n'ont pas pu être enregistrées."),
      );
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  private draft(rule: DeliveryZoneWindowRulePayload): DraftRule {
    this.nextKey += 1;
    return { ...rule, key: this.nextKey };
  }

  private touch(): void {
    this.dirty.set(true);
    this.refusal.set(null);
  }

  /**
   * La règle s'ouvre du MÊME côté que ce panneau. Une boîte centrée se pose
   * au-dessus des panneaux latéraux avec son fond : une règle ouverte à droite
   * passerait dessous, et chaque clic dans la règle tomberait sur ce fond, qui
   * referme la zone.
   */
  private async openRule(
    data: ZoneWindowRulePanelData,
  ): Promise<DeliveryZoneWindowRulePayload | undefined> {
    const ref = this.panels.open<ZoneWindowRulePanelData, DeliveryZoneWindowRulePayload>(
      ZoneWindowRulePanel,
      { data, width: 'md', stack: true, side: dialogSide() },
    );
    return await ref.closed;
  }
}

/** La charge sans son identifiant local : ce que le `PUT` attend. */
function withoutKey(rule: DraftRule): DeliveryZoneWindowRulePayload {
  const { key: _key, ...payload } = rule;
  return payload;
}
