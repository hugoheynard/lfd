import { deadlinesFor, deliverySpecsSchema, slotsFor, weekdayOfDate } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  type DeliveryDefaults,
  DeliveryDefaultsReader,
  NO_DELIVERY_DEFAULTS,
} from "../domain/ports/delivery-defaults.reader.js";

/**
 * Les consignes d'une adresse du carnet, lues **au moment de la commande** —
 * après quoi elles sont figées sur elle et plus jamais relues.
 *
 * Le JSON est validé plutôt que casté : une adresse antérieure aux consignes
 * n'en porte pas, et une forme inattendue ne doit pas entrer dans une commande.
 * Dans les deux cas on retombe sur « aucun réglage », ce qui rend simplement
 * tout ce que le client saisit *choisi* plutôt que *repris*.
 */
@Injectable()
export class PrismaDeliveryDefaultsReader extends DeliveryDefaultsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(addressId: string, companyId: string, day: string | null): Promise<DeliveryDefaults> {
    // La société vient avec l'adresse : la signature se résout ICI, et c'est le
    // seul endroit où les deux étages sont visibles ensemble. Les lire en deux
    // requêtes laisserait à l'appelant le soin de les composer — donc à chaque
    // appelant, donc un jour à un appelant qui l'oublie.
    // 🔴 Le mur est DANS la requête : une adresse d'une autre société n'est pas
    // trouvée, et retombe sur « aucun réglage » comme une adresse inconnue.
    const row = await this.prisma.address.findFirst({
      where: { id: addressId, companyId },
      select: {
        id: true,
        deliverySpecs: true,
        company: { select: { deliverySignatureRequired: true } },
        // Le filtre de relation porte le mur de la procédure aussi : l'adresse
        // est déjà sous `companyId`, la procédure le redit sur sa propre ligne.
        deliveryProcedure: {
          where: { companyId },
          select: {
            steps: { orderBy: { position: "asc" }, select: { title: true, body: true } },
          },
        },
      },
    });
    if (row === null) {
      return NO_DELIVERY_DEFAULTS;
    }
    const floor = row.company.deliverySignatureRequired;
    const procedure = (row.deliveryProcedure?.steps ?? []).map((step) => ({
      title: step.title,
      body: step.body,
    }));
    const specs = deliverySpecsSchema.safeParse(row.deliverySpecs);
    if (!specs.success) {
      // Une adresse sans consignes lisibles hérite : elle n'a jamais rien
      // décidé, et le socle de la société est ce qu'il reste de vrai.
      return {
        ...NO_DELIVERY_DEFAULTS,
        signatureRequired: floor,
        bookAddressId: row.id,
        procedure,
      };
    }
    const weekday = day === null ? null : weekdayOfDate(day);
    // Plusieurs créneaux le même jour : la passation CHOISIT, rien n'est
    // prérempli. Un seul : il vaut reprise (§14.1). Sans jour choisi, seuls
    // les créneaux « tous les jours » comptent.
    const daySlots = slotsFor(specs.data, weekday);
    return {
      contact: specs.data.deliveryContact,
      // `null` = l'adresse hérite. C'est la seule ligne de tout ce chantier qui
      // décide vraiment : deux états auraient figé le socle au moment où
      // l'adresse a été créée.
      signatureRequired: specs.data.signatureRequired ?? floor,
      window: daySlots.length === 1 ? (daySlots[0] ?? null) : null,
      windowMode: specs.data.windowMode ?? null,
      deadlines: deadlinesFor(specs.data.deadlines, weekday),
      slots: daySlots,
      bookAddressId: row.id,
      addressNote: specs.data.note,
      procedure,
    };
  }
}
