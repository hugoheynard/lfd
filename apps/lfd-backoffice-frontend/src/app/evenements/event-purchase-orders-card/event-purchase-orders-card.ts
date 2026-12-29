import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventOrderView, EventPurchaseOrderView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents } from '../../shared/gesture-intents';
import { EventPurchaseOrderRow } from '../event-purchase-order-row/event-purchase-order-row';
import {
  canBeIssued,
  issuableTogether,
  issueHolds,
  purchaseOrderFileName,
  purchaseOrderRows,
  unassignedSentence,
  type PurchaseOrderRow,
} from '../event-purchase-orders';
import { runningSupplyOrder } from '../event-supply';
import { EventSupplyOrder } from '../event-supply-order/event-supply-order';
import { EventsService } from '../events.service';

/** Le geste en cours. */
interface Gesture {
  /** Le fournisseur dont le bon part ; `null` pour une annulation ou un téléchargement. */
  readonly issuing: string | null;
  /** « Émettre tous les bons ». */
  readonly all: boolean;
}

/**
 * **Les bons de commande d'une commande de l'événement**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 4) : un par
 * fournisseur, émis depuis ce qui est ENREGISTRÉ. L'application n'envoie rien :
 * le PDF se télécharge et se transmet à la main.
 */
@Component({
  selector: 'app-event-purchase-orders-card',
  imports: [
    EventPurchaseOrderRow,
    EventSupplyOrder,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    RouterLink,
  ],
  templateUrl: './event-purchase-orders-card.html',
  styleUrl: './event-purchase-orders-card.scss',
})
export class EventPurchaseOrdersCard {
  private readonly api = inject(EventsService);
  private readonly notify = inject(NotifyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /**
   * Jamais oubliées : le sujet porte la révision et la version à émettre, et
   * redemander la même est le même geste, réponse perdue comprise.
   */
  private readonly intents = new GestureIntents();

  readonly eventId = input.required<string>();
  /** La commande ENREGISTRÉE, pas la saisie en cours. */
  readonly order = input.required<EventOrderView>();
  /** L'événement a un organisateur : c'est lui qui commande. */
  readonly organized = input.required<boolean>();
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** Des changements de lignes ne sont pas enregistrés. */
  readonly unsaved = input.required<boolean>();
  /** Les fournisseurs qui sont notre atelier : leur bon se commande dans l'application. */
  readonly workshops = input<ReadonlySet<string>>(new Set());
  /** Le client de l'événement est un compte enregistré. */
  readonly customerHasAccount = input(false);
  /** Relit la commande ; attendue, pour qu'aucun geste ne reparte sur l'état d'avant. */
  readonly refresh = input.required<() => Promise<void>>();

  protected readonly gesture = signal<Gesture | null>(null);
  protected readonly refusal = signal<string | null>(null);
  private readonly suppliers = viewChildren(EventPurchaseOrderRow);

  protected readonly rows = computed(() => purchaseOrderRows(this.order()));
  protected readonly unassigned = computed(() => unassignedSentence(this.order().lines));
  private readonly someIssuable = computed(() => this.canWrite() && this.rows().some(canBeIssued));
  private readonly holds = computed(() => issueHolds(this.order(), this.organized()));
  /** Ce qui manque à l'événement, dit seulement à qui aurait un bon à émettre. */
  protected readonly shownHolds = computed(() => (this.someIssuable() ? this.holds() : []));
  protected readonly saveFirst = computed(() => this.someIssuable() && this.unsaved());
  /** Ce qui retient tous les bons à la fois. */
  protected readonly held = computed(() => this.unsaved() || this.holds().length > 0);
  protected readonly together = computed(() =>
    this.canWrite() && this.holds().length === 0 ? issuableTogether(this.rows()) : [],
  );

  /** Le numéro de la commande qui continuerait si ce bon s'annulait ; `null` : aucune. */
  protected runningOn({ versions }: PurchaseOrderRow): string | null {
    const running = runningSupplyOrder(this.order());
    return running !== null && versions.some(({ id }) => id === running.purchaseOrderId)
      ? running.orderNumber
      : null;
  }

  protected issue(row: PurchaseOrderRow): Promise<void> {
    return this.run({ issuing: row.supplierId, all: false }, row.supplierId, async () => {
      await this.send(row);
      this.notify.success(
        `Bon de commande émis pour ${row.supplierName}. Téléchargez-le et transmettez-le.`,
      );
    });
  }

  /** L'un après l'autre ; le premier refus arrête la suite et dit ce qui est parti. */
  protected issueAll(): Promise<void> {
    const rows = this.together();
    return this.run({ issuing: null, all: true }, rows[0]?.supplierId ?? null, async () => {
      for (const [index, row] of rows.entries()) {
        this.gesture.set({ issuing: row.supplierId, all: true });
        try {
          await this.send(row);
        } catch (error) {
          throw new PartialIssueError(rows, index, refusalOf(error));
        }
      }
      this.notify.success(
        `${String(rows.length)} bons de commande émis. Téléchargez-les et transmettez-les.`,
      );
    });
  }

  protected cancel(row: PurchaseOrderRow, bon: EventPurchaseOrderView): Promise<void> {
    return this.run({ issuing: null, all: false }, row.supplierId, async () => {
      await this.api.cancelPurchaseOrder(this.eventId(), bon.id);
      this.notify.success(`Bon ${bon.number} annulé. Prévenez ${row.supplierName}.`);
    });
  }

  protected async download(bon: EventPurchaseOrderView): Promise<void> {
    if (this.gesture() !== null) {
      return;
    }
    this.gesture.set({ issuing: null, all: false });
    try {
      const file = await this.api.purchaseOrderFile(this.eventId(), bon.id);
      saveBlob(file, purchaseOrderFileName(bon));
    } catch (error) {
      this.notify.refused(null, await blobRefusalMessage(error));
    } finally {
      this.gesture.set(null);
    }
  }

  private async send(row: PurchaseOrderRow): Promise<void> {
    const { id, linesRevision } = this.order();
    const payload = { supplierId: row.supplierId, expectedLinesRevision: linesRevision };
    const subject = `purchase-order:${id}:${JSON.stringify(payload)}:v${String(row.nextVersion)}`;
    await this.api.issuePurchaseOrder(this.eventId(), id, payload, this.intents.keyFor(subject));
  }

  /** Joue un geste, dit son refus, et relit dans les deux cas : un refus vient souvent d'un écran en retard. */
  private async run(
    gesture: Gesture,
    focused: string | null,
    act: () => Promise<void>,
  ): Promise<void> {
    if (this.gesture() !== null) {
      return;
    }
    this.gesture.set(gesture);
    this.refusal.set(null);
    let done = false;
    try {
      await act();
      done = true;
    } catch (error) {
      this.refusal.set(refusalOf(error));
    }
    await this.refresh()();
    this.gesture.set(null);
    if (done) {
      this.keepFocus(focused);
    }
  }

  /** Le bouton cliqué va disparaître ; qui est déjà parti écrire ailleurs n'est pas dérangé. */
  private keepFocus(supplierId: string | null): void {
    const active = document.activeElement;
    if (active === null || active === document.body || this.host.nativeElement.contains(active)) {
      this.suppliers()
        .find((entry) => entry.row().supplierId === supplierId)
        ?.focus();
    }
  }
}

/** « Émettre tous les bons », arrêté en route : ce qui est parti, ce qui a été refusé, ce qui reste. */
class PartialIssueError extends Error {
  constructor(rows: readonly PurchaseOrderRow[], failed: number, reason: string) {
    const names = rows.map(({ supplierName }) => supplierName);
    const rest = names.slice(failed + 1);
    super(
      [
        failed === 0
          ? 'Aucun bon n’est parti.'
          : `Bons émis : ${names.slice(0, failed).join(', ')}.`,
        `Arrêt sur ${names[failed] ?? ''} : ${reason}`,
        ...(rest.length === 0 ? [] : [`Pas encore émis : ${rest.join(', ')}.`]),
      ].join(' '),
    );
  }
}

/** Un message déjà composé par la carte se garde ; le reste se lit dans l'enveloppe de l'API. */
function refusalOf(error: unknown): string {
  return error instanceof PartialIssueError
    ? error.message
    : httpErrorMessage(error, 'Le geste n’a pas abouti. Réessayez dans un instant.');
}
