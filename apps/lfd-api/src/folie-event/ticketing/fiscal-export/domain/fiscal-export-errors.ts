import {
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/** Une période qui finit avant de commencer : rien ne s'exporte à l'envers. */
export class FiscalPeriodReversedError extends DomainError {
  constructor(from: string, to: string) {
    super(
      "folie_event.fiscal_export.period_reversed",
      `La période commence le ${from} et finit le ${to} : choisissez une date de fin postérieure au début.`,
    );
  }
}

/** Un jour que le calendrier ne connaît pas (`2026-02-30`) : la forme seule ne le refuse pas. */
export class FiscalDayUnreadableError extends DomainError {
  constructor(day: string) {
    super(
      "folie_event.fiscal_export.day_unreadable",
      `Le ${day} n'existe pas au calendrier : choisissez un jour réel.`,
    );
  }
}

/** Une période plus longue qu'une année : l'export se fait en plusieurs fois. */
export class FiscalPeriodTooLongError extends DomainError {
  constructor(days: number, max: number) {
    super(
      "folie_event.fiscal_export.period_too_long",
      `La période couvre ${String(days)} jours, au plus ${String(max)} : exportez l'année en plusieurs fois.`,
    );
  }
}

/** La société demandée est inconnue, ou la personne ne la gère pas : la même réponse. */
export class FiscalExportEntityNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.fiscal_export.entity_not_found",
      "Cette société n'existe pas, ou vous ne la gérez pas : choisissez une société de votre liste.",
    );
  }
}

/** Une valeur écrite en base que l'export ne sait pas dire : il refuse plutôt que d'inventer. */
export class UnknownFiscalValueError extends TechnicalError {
  constructor(field: string, value: string, ticketCode: string) {
    super(
      "folie_event.fiscal_export.unknown_value",
      `Le billet ${ticketCode} porte « ${value} » en ${field}, que l'export ne sait pas écrire : signalez-le à l'équipe technique, aucun fichier n'est produit.`,
    );
  }
}
