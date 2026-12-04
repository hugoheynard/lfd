import { Injectable } from "@nestjs/common";
import type { DeclareLegalEntityPayload } from "@lfd/contracts";

import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { Clock } from "../../../platform/time/clock.js";
import { LegalEntities } from "../../channels/gestures/legal-entities.js";
import { LegalEntity } from "../domain/entities/legal-entity.js";
import { LegalEntityDeclaredEvent } from "../domain/events/legal-entity.events.js";
import { LegalEntityRepository } from "../domain/ports/legal-entity.repository.js";
import { LegalAddress } from "../domain/value-objects/legal-address.js";
import { Siren } from "../domain/value-objects/siren.js";

/**
 * Déclare une entité émettrice — **sans ICS ni compte bancaire**, dans l'unité
 * de travail de l'appelant.
 *
 * L'identifiant créancier arrive de la Banque de France des semaines après
 * qu'on a saisi la raison sociale : la complétude est une propriété qu'on
 * ACQUIERT (`canCollect`), pas une condition d'existence.
 *
 * L'identité est frappée ici, par `IdGenerator`, jamais par la base : c'est
 * ce qui permet à la RUM d'un mandat d'en dériver avant la première écriture.
 *
 * N'ouvre pas de transaction : l'application qui déclare y écrit aussi la
 * facturation et le prélèvement de l'entité, et les trois lignes naissent
 * ensemble ou pas du tout (`plan-legal-entities.md`, § 9 bis a). Le fait
 * `legal_entity.declared` part dans la même transaction.
 */
@Injectable()
export class DeclareLegalEntityGesture extends LegalEntities {
  constructor(
    private readonly entities: LegalEntityRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
  ) {
    super();
  }

  async declare(
    payload: DeclareLegalEntityPayload,
  ): Promise<{ readonly id: string; readonly name: string }> {
    const id = this.ids.next();
    const entity = LegalEntity.declare({
      id,
      name: payload.name,
      legalForm: payload.legalForm,
      // Les value objects valident : un SIREN à treize chiffres est refusé ici,
      // pas par une contrainte de base qui ne saurait pas dire pourquoi.
      siren: Siren.create(payload.siren),
      address: LegalAddress.create(payload.address),
      rcs: payload.rcs,
      shareCapitalCents: payload.shareCapitalCents,
      vatNumber: payload.vatNumber,
    });
    await this.entities.save(entity);
    await this.events.publishTraced(
      new LegalEntityDeclaredEvent(
        { id, name: entity.name },
        this.clock.now(),
        payload.name,
        payload.siren,
      ),
    );
    return { id, name: entity.name };
  }
}
