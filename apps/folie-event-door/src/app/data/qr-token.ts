/** Au-delà, le serveur refuserait l'envoi, et ce n'est pas un de nos billets (`door-payloads.ts`). */
const QR_MAX_LENGTH = 512;

/** `<kid>.<billet>.<signature base64url>`. */
const TICKET_QR = /^(?<kid>[^.\s]+)\.(?<ticketId>[^.\s]{1,64})\.(?<signature>[A-Za-z0-9_-]+)$/u;

/** Les trois parts d'un QR de billet. */
export interface TicketQr {
  readonly qr: string;
  readonly kid: string;
  readonly ticketId: string;
  readonly signature: string;
}

/** Les parts d'un texte qui a la forme d'un billet ; `null` : autre chose. */
export function ticketQrOf(text: string): TicketQr | null {
  const qr = text.trim();
  const groups = qr.length > QR_MAX_LENGTH ? undefined : TICKET_QR.exec(qr)?.groups;
  const { kid, ticketId, signature } = groups ?? {};
  return kid === undefined || ticketId === undefined || signature === undefined
    ? null
    : { qr, kid, ticketId, signature };
}
