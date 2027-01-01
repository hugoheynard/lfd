import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldIconComponent } from 'fold-ng';

import { Door } from '../data/door';
import { CLOCK_TOLERANCE_MS, DoorClock } from '../data/door-clock';
import { DoorDesk } from '../data/door-desk';
import { TicketVerifier } from '../data/ticket-verifier';
import { AppVersion } from '../device/app-version';
import { askCamera, deviceChecks, type DeviceChecks } from '../device/device-checks';
import { DeviceSignals } from '../device/signals';
import { DoorMenu } from '../door-menu/door-menu';
import { GiveBack } from '../give-back/give-back';
import { LinkPills } from '../link-pills/link-pills';
import { Words } from '../words/words';

type CheckKey = 'list' | 'signatures' | 'offline' | 'storage' | 'camera' | 'clock' | 'battery';

interface Check {
  readonly key: CheckKey;
  readonly label: string;
  /** `optional` : le téléphone ne sait pas le dire, on le conseille seulement. */
  readonly state: 'done' | 'todo' | 'optional';
  readonly value: string;
}

/** Sans eux, on ne scanne pas : ils se montrent à part, avec leur geste. */
const BLOCKING: ReadonlySet<CheckKey> = new Set(['list', 'signatures', 'camera']);
const ENOUGH_BATTERY = 0.5;
const RING_LENGTH = 2 * Math.PI * 27;

/** **Prêt ?** Ce qu'on contrôle avant l'ouverture, quand il est encore temps de changer de téléphone. */
@Component({
  selector: 'app-ready-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DoorMenu,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    GiveBack,
    LinkPills,
  ],
  templateUrl: './ready-screen.html',
  styleUrl: './ready-screen.scss',
})
export class ReadyScreen {
  /** On scanne. */
  readonly started = output();

  private readonly door = inject(Door);
  private readonly clock = inject(DoorClock);
  private readonly version = inject(AppVersion);
  private readonly verifier = inject(TicketVerifier);
  private readonly signals = inject(DeviceSignals);
  private readonly words = inject(Words);
  protected readonly t = this.words.t;
  protected readonly desk = inject(DoorDesk);
  /** « Scanner » demandait une autre soirée : on garde celle-ci, et on le dit. */
  protected readonly otherAsked = computed(() => this.door.arrivalRefusal() === 'other_session');

  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  private readonly device = signal<DeviceChecks | null>(null);
  private readonly canVerify = signal<boolean | null>(null);

  protected readonly title = computed(() => {
    const session = this.desk.session();
    return session === null
      ? (this.desk.access()?.label ?? '')
      : this.words.of(session.session.title);
  });
  protected readonly when = computed(() => {
    const session = this.desk.session()?.session;
    return session === undefined
      ? ''
      : this.t().ready.when(this.words.day(session.startsAt), this.words.time(session.doorsAt));
  });
  private readonly checks = computed((): readonly Check[] => {
    const device = this.device();
    const { ready } = this.t();
    const check = (key: CheckKey, done: boolean, good: string, otherwise: string): Check => ({
      key,
      label: ready[key],
      state: done ? 'done' : 'todo',
      value: done ? good : otherwise,
    });
    return [
      check(
        'list',
        this.desk.session() !== null,
        ready.listCount(this.desk.tickets().size),
        ready.listMissing,
      ),
      check('signatures', this.canVerify() !== false, ready.signaturesOn, ready.signaturesOff),
      check('offline', this.version.offlineReady() === true, ready.offlineOn, ready.offlineOff),
      check(
        'storage',
        this.desk.durable() && device?.persisted !== false,
        ready.storageOn,
        this.desk.durable() ? ready.storageShort : ready.storageNone,
      ),
      check(
        'camera',
        device?.camera === 'granted',
        ready.cameraOn,
        device?.camera === 'denied' ? ready.cameraDenied : ready.cameraAsk,
      ),
      check(
        'clock',
        Math.abs(this.clock.offset()) <= CLOCK_TOLERANCE_MS,
        ready.clockOn,
        ready.clockOff,
      ),
      this.batteryCheck(device?.battery ?? null),
    ];
  });
  /** Tant que le téléphone n'a pas répondu, la caméra n'est pas un obstacle. */
  protected readonly blocking = computed(() =>
    this.checks().filter(
      ({ key, state }) =>
        state === 'todo' && BLOCKING.has(key) && (key !== 'camera' || this.device() !== null),
    ),
  );
  protected readonly others = computed(() => {
    const blocking = new Set(this.blocking());
    return this.checks().filter((check) => !blocking.has(check));
  });
  protected readonly score = computed(() => {
    const counted = this.checks().filter(({ state }) => state !== 'optional');
    const todo = counted.filter(({ state }) => state === 'todo');
    const done = counted.length - todo.length;
    const blocking = this.blocking();
    const { ready } = this.t();
    const listed = this.desk.session() !== null;
    return {
      listed,
      title: (listed ? ready.score : ready.notReady)(done, counted.length),
      ring: ready.ring(done, counted.length),
      gap: RING_LENGTH * (1 - done / counted.length),
      rest:
        todo.length === 0
          ? ready.allGood
          : ready.todo(
              (blocking.length > 0 ? blocking : todo).map(({ label }) => label).join(', '),
            ),
    };
  });
  protected readonly ring = RING_LENGTH;
  protected readonly canAsk = computed(() => this.device()?.camera === 'prompt');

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

  protected async allowCamera(): Promise<void> {
    const granted = await askCamera();
    await this.look();
    if (granted) {
      // Safari redit « à demander » juste après avoir accordé.
      this.device.update((device) => device && { ...device, camera: 'granted' });
    }
  }

  private async look(): Promise<void> {
    const keys = this.desk.session()?.verificationKeys;
    const [device, canVerify] = await Promise.all([
      deviceChecks(),
      keys === undefined ? null : this.verifier.supported(keys),
      this.version.look(),
    ]);
    this.device.set(device);
    this.canVerify.set(canVerify);
  }

  private batteryCheck(battery: DeviceChecks['battery']): Check {
    const { battery: label, batteryUnknown, batteryLow } = this.t().ready;
    if (battery === null) {
      return { key: 'battery', label, state: 'optional', value: batteryUnknown };
    }
    const level = this.words.percent(battery.level);
    return battery.charging || battery.level >= ENOUGH_BATTERY
      ? { key: 'battery', label, state: 'done', value: level }
      : { key: 'battery', label, state: 'todo', value: batteryLow(level) };
  }
}
