import { inject, Injectable } from '@angular/core';
import type { FolieEventCardCollection } from '@lfd/folie-event-contracts';
import { loadStripe } from '@stripe/stripe-js/pure';
import type { PaymentIntent, Stripe } from '@stripe/stripe-js';

/** Le chargement du script de Stripe, isolé : un test le remplace. */
@Injectable({ providedIn: 'root' })
export class StripeLoader {
  /** `null` : le script n'a pas pu se charger. */
  load(publishableKey: string): Promise<Stripe | null> {
    return loadStripe(publishableKey);
  }
}

/**
 * Où en est la carte, **relu chez le prestataire** :
 *
 * - `to_pay` : rien n'est débité, le formulaire peut se montrer ;
 * - `sent` : encaissé, ou la banque y travaille — ne plus montrer la carte ;
 * - `cancelled` : l'échéance passée, l'API a annulé ce paiement — rien n'est débité ;
 * - `unknown` : on n'a pas pu le savoir — ne pas proposer de repayer.
 */
export type CardProgress = 'to_pay' | 'sent' | 'cancelled' | 'unknown';

/** Débité, ou on ne le sait pas : dans les deux cas, plus de carte à l'écran. */
export type CardSent = Extract<CardProgress, 'sent' | 'unknown'>;

export interface CardAttempt {
  readonly progress: CardProgress;
  /** La phrase du prestataire, écrite pour le porteur de la carte. */
  readonly message: string | null;
}

export interface MountedCard {
  readonly progress: () => Promise<CardProgress>;
  readonly show: (host: HTMLElement) => void;
  readonly pay: () => Promise<CardAttempt>;
}

/**
 * **Le seul endroit du site qui connaît le prestataire de carte.** Une erreur
 * de confirmation n'est pas un refus : le réseau peut tomber après le débit.
 * L'issue se relit donc toujours sur l'intention, jamais sur l'erreur.
 */
@Injectable({ providedIn: 'root' })
export class CardDesk {
  private readonly loader = inject(StripeLoader);

  /** `null` : rien ne peut se monter (script injoignable, prestataire inconnu). */
  async open(collection: FolieEventCardCollection): Promise<MountedCard | null> {
    if (collection.kind !== 'embedded' || collection.provider !== 'stripe') {
      return null;
    }
    const { publishableKey, token } = collection;
    const stripe = await this.loader.load(publishableKey).catch(() => null);
    if (stripe === null) {
      return null;
    }
    const elements = stripe.elements({ clientSecret: token, locale: 'fr' });
    const progress = () => progressOf(stripe, token);
    return {
      progress,
      show: (host) => {
        elements
          .create('payment', {
            wallets: { applePay: 'auto', googlePay: 'auto' },
            paymentMethodOrder: ['apple_pay', 'google_pay', 'card'],
          })
          .mount(host);
      },
      pay: async () => {
        const message = await confirm(stripe, elements);
        return { progress: await progress(), message };
      },
    };
  }
}

async function confirm(
  stripe: Stripe,
  elements: ReturnType<Stripe['elements']>,
): Promise<string | null> {
  try {
    const { error } = await stripe.confirmPayment({ elements, redirect: 'if_required' });
    return error?.message ?? null;
  } catch {
    return null;
  }
}

async function progressOf(stripe: Stripe, token: string): Promise<CardProgress> {
  try {
    const { paymentIntent } = await stripe.retrievePaymentIntent(token);
    return paymentIntent === undefined ? 'unknown' : progressIn(paymentIntent.status);
  } catch {
    return 'unknown';
  }
}

function progressIn(status: PaymentIntent.Status): CardProgress {
  switch (status) {
    case 'succeeded':
    case 'processing':
    case 'requires_capture':
      return 'sent';
    case 'requires_payment_method':
    case 'requires_confirmation':
    case 'requires_action':
      return 'to_pay';
    case 'canceled':
      return 'cancelled';
  }
}
