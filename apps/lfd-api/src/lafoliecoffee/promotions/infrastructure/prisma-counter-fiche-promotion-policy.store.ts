import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../platform/database/transaction.store.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import {
  asCounterFicheAudience,
  DEFAULT_COUNTER_FICHE_AUDIENCE,
  type CounterFicheAudience,
} from "../domain/counter-fiche-audience.js";
import {
  CounterFichePromotionPolicy,
  type CounterFichePromotionPolicyState,
} from "../domain/counter-fiche-promotion-policy.js";
import { UnknownCounterFicheAudienceError } from "../domain/errors/counter-fiche-policy-errors.js";
import { CounterFichePromotionAudience } from "../domain/ports/counter-fiche-promotion-audience.js";
import type { CounterFichePromotionPolicyRepository } from "../domain/ports/counter-fiche-promotion-policy.repository.js";

/** La clé de l'unique ligne — tenue aussi par le CHECK `counter_fiche_promotion_policy_single_row`. */
const POLICY_ID = "counter_fiche";

/** Le verrou du réglage demandé hors transaction : une faute de câblage. */
export class CounterFichePolicyLockOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "promotions.counter_fiche_policy_lock_outside_transaction",
      "Le verrou du réglage des fiches du comptoir exige une transaction ouverte : appeler loadLocked sous UnitOfWork.run.",
    );
  }
}

interface PolicyRow {
  readonly counterFichePromotionAudience: string;
  readonly revision: number;
  readonly changedAt: Date;
  readonly changedByStaffId: string | null;
}

/**
 * Le réglage des fiches du comptoir, sur une ligne. Une classe pour les deux
 * ports, liés chacun par `useExisting` : c'est la même ligne. Le fait d'un
 * changement part dans la boîte d'envoi de la transaction ambiante.
 */
@Injectable()
export class PrismaCounterFichePromotionPolicyStore
  extends CounterFichePromotionAudience
  implements CounterFichePromotionPolicyRepository
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly facts: DurablePublisher,
  ) {
    super();
  }

  async current(): Promise<CounterFicheAudience> {
    const row = await this.prisma.counterFichePromotionPolicy.findUnique({
      where: { id: POLICY_ID },
      select: { counterFichePromotionAudience: true },
    });
    return row === null
      ? DEFAULT_COUNTER_FICHE_AUDIENCE
      : audienceOf(row.counterFichePromotionAudience);
  }

  async loadLocked(): Promise<CounterFichePromotionPolicy> {
    if (currentTransaction() === undefined) {
      throw new CounterFichePolicyLockOutsideTransactionError();
    }
    const rows = await this.prisma.$queryRaw<readonly PolicyRow[]>`
      SELECT "counter_fiche_promotion_audience" AS "counterFichePromotionAudience",
             "revision", "changed_at" AS "changedAt", "changed_by_staff_id" AS "changedByStaffId"
      FROM "public"."counter_fiche_promotion_policy"
      WHERE "id" = ${POLICY_ID}
      FOR UPDATE
    `;
    const row = rows[0];
    return CounterFichePromotionPolicy.rehydrate(row === undefined ? null : stateOf(row));
  }

  async save(policy: CounterFichePromotionPolicy): Promise<void> {
    // Un réglage relu sans changement n'a rien à écrire : seul un changement
    // porte l'auteur et l'instant que la ligne exige.
    const change = policy.changed;
    if (change === null) {
      return;
    }
    const data = {
      counterFichePromotionAudience: change.to,
      revision: change.revision,
      changedAt: change.at,
      changedByStaffId: change.byStaffId,
    };
    await this.prisma.counterFichePromotionPolicy.upsert({
      where: { id: POLICY_ID },
      create: { id: POLICY_ID, ...data },
      update: data,
    });
    await this.facts.publish(change.durableFact());
  }
}

function stateOf(row: PolicyRow): CounterFichePromotionPolicyState {
  return {
    audience: audienceOf(row.counterFichePromotionAudience),
    revision: row.revision,
    changedAt: row.changedAt,
    changedByStaffId: row.changedByStaffId,
  };
}

/** @throws {UnknownCounterFicheAudienceError} valeur hors du CHECK. */
function audienceOf(value: string): CounterFicheAudience {
  const audience = asCounterFicheAudience(value);
  if (audience === null) {
    throw new UnknownCounterFicheAudienceError(value);
  }
  return audience;
}
