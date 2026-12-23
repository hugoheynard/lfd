import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingPartyRequestView } from "@lfd/backoffice-contracts";
import { FoldButtonComponent, FoldCalloutComponent } from "fold-ng";

import { requestLabel } from "../model/party-requests";
import { counted } from "../model/placement";

export interface RequestDecision {
  readonly requestId: string;
  readonly accepted: boolean;
}

/**
 * **Les demandes des clients** : ils ont entré le code d'une tablée déjà placée
 * ou verrouillée. Accepter réunit, sans déplacer personne ; l'équipe place ensuite.
 */
@Component({
  selector: "lfd-party-requests",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  templateUrl: "./party-requests.html",
  styleUrl: "./party-requests.scss",
})
export class PartyRequests {
  readonly requests = input.required<readonly SeatingPartyRequestView[]>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  readonly decided = output<RequestDecision>();

  protected readonly title = computed(() =>
    counted(this.requests().length, "demande de client", "demandes de clients"),
  );
  protected readonly lines = computed(() =>
    this.requests().map((request) => ({
      id: request.id,
      label: requestLabel(request),
      who: `${request.bookingName} veut être avec ${request.targetBookingName}`,
    })),
  );

  protected decide(requestId: string, accepted: boolean): void {
    if (this.editable() && !this.busy()) {
      this.decided.emit({ requestId, accepted });
    }
  }
}
