import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldChecklistComponent,
  type FoldChecklistItem,
} from 'fold-ng';

import { Door } from '../data/door';
import { CLOCK_TOLERANCE_MS, DoorClock } from '../data/door-clock';
import { DoorDesk } from '../data/door-desk';
import { TicketVerifier } from '../data/ticket-verifier';
import { AppVersion } from '../device/app-version';
import { DeviceSignals } from '../device/signals';
import { deviceChecks, type DeviceChecks } from '../device/device-checks';
import { GiveBack } from '../give-back/give-back';
import { clockLabel, dayLabel, textOf } from '../labels';

/** **Prêt ?** Ce qu'on contrôle avant l'ouverture, quand il est encore temps de changer de téléphone. */
@Component({
  selector: 'app-ready-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldChecklistComponent, GiveBack],
  templateUrl: './ready-screen.html',
})
export class ReadyScreen {
  /** On scanne. */
  readonly started = output();

  private readonly door = inject(Door);
  private readonly clock = inject(DoorClock);
  private readonly version = inject(AppVersion);
  private readonly verifier = inject(TicketVerifier);
  private readonly signals = inject(DeviceSignals);
  protected readonly desk = inject(DoorDesk);
  /** « Scanner » demandait une autre soirée : on garde celle-ci, et on le dit. */
  protected readonly otherAsked = computed(() => this.door.arrivalRefusal() === 'other_session');

  /** Dits par le lecteur d'écran, à la place de la coche. */
  protected readonly stateLabels = {
    done: 'Prêt :',
    todo: 'À voir :',
    optional: 'Conseil :',
  };
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  private readonly checks = signal<DeviceChecks | null>(null);
  private readonly canVerify = signal<boolean | null>(null);

  protected readonly title = computed(() => {
    const session = this.desk.session();
    return session === null ? '' : textOf(session.session.title);
  });
  protected readonly when = computed(() => {
    const session = this.desk.session()?.session;
    return session === undefined
      ? ''
      : `${dayLabel(session.startsAt)}, ouverture à ${clockLabel(session.doorsAt)}`;
  });
  protected readonly items = computed((): readonly FoldChecklistItem[] => {
    const tickets = this.desk.tickets().size;
    const checks = this.checks();
    return [
      this.desk.session() === null
        ? item(false, 'La liste n’est pas chargée')
        : item(true, `Liste chargée : ${String(tickets)} ${tickets > 1 ? 'billets' : 'billet'}`),
      item(
        this.canVerify() !== false,
        'Le téléphone sait contrôler un billet',
        'Ce téléphone ne sait pas contrôler un billet : mettez-le à jour, ou prenez-en un autre',
      ),
      item(
        this.version.offlineReady() === true,
        'L’application s’ouvre sans réseau',
        'L’application ne s’ouvrira pas sans réseau : rechargez-la avec du réseau',
      ),
      item(
        this.desk.durable() && checks?.persisted !== false,
        'Les passages sont gardés sur le téléphone',
        this.desk.durable()
          ? 'Le téléphone peut effacer les passages s’il manque de place : libérez-en'
          : 'Ce navigateur ne garde rien : ne fermez pas l’application de la soirée',
      ),
      item(
        checks?.camera === 'granted',
        'Appareil photo autorisé',
        checks?.camera === 'denied'
          ? 'Appareil photo refusé : autorisez-le dans les réglages du téléphone'
          : 'Appareil photo : le téléphone demandera l’autorisation au premier scan',
      ),
      item(
        Math.abs(this.clock.offset()) <= CLOCK_TOLERANCE_MS,
        'Le téléphone est à l’heure',
        'L’heure du téléphone est fausse : l’application la corrige, mais réglez-la',
      ),
      batteryItem(checks?.battery ?? null),
    ];
  });

  constructor() {
    void this.look();
  }

  protected async start(): Promise<void> {
    // Dans le geste : le navigateur ne rend le son qu'à ce moment.
    await this.signals.unlock();
    this.started.emit();
  }

  protected async reload(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(!(await this.door.loadList()));
    this.loading.set(false);
    await this.look();
  }

  private async look(): Promise<void> {
    const keys = this.desk.session()?.verificationKeys;
    const [checks, canVerify] = await Promise.all([
      deviceChecks(),
      keys === undefined ? null : this.verifier.supported(keys),
      this.version.look(),
    ]);
    this.checks.set(checks);
    this.canVerify.set(canVerify);
  }
}

function item(done: boolean, label: string, otherwise = label): FoldChecklistItem {
  return { label: done ? label : otherwise, state: done ? 'done' : 'todo' };
}

const ENOUGH_BATTERY = 0.5;

function batteryItem(battery: DeviceChecks['battery']): FoldChecklistItem {
  if (battery === null) {
    return { label: 'Batterie : vérifiez-la, et prévoyez un chargeur', state: 'optional' };
  }
  const level = `Batterie à ${String(Math.round(battery.level * 100))} %`;
  return item(
    battery.charging || battery.level >= ENOUGH_BATTERY,
    level,
    `${level} : branchez le téléphone`,
  );
}
