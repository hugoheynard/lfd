import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';

import type { WorkerStatus } from '../../service-worker/messages';

const WORKER = '/service-worker.js';
const ANSWER_WITHIN_MS = 5_000;

/**
 * **La version de l'application** (`plan-scan.md`, § 6). Le service worker sert
 * la version choisie ; une version neuve attend un geste, proposé seulement
 * quand aucune séance n'est ouverte.
 */
@Injectable({ providedIn: 'root' })
export class AppVersion {
  private readonly window = inject(DOCUMENT).defaultView;
  /** L'application s'ouvrira-t-elle sans réseau ? `null` : pas encore su. */
  readonly offlineReady = signal<boolean | null>(null);
  /** Une version neuve est là, complète. */
  readonly updateReady = signal(false);

  async start(): Promise<void> {
    if (!('serviceWorker' in navigator)) {
      this.offlineReady.set(false);
      return;
    }
    try {
      const registration = await navigator.serviceWorker.register(WORKER, {
        updateViaCache: 'none',
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => void this.look());
      await navigator.serviceWorker.ready;
      await this.look();
      await registration.update().catch(() => undefined);
    } catch {
      this.offlineReady.set(navigator.serviceWorker.controller !== null);
    }
  }

  /** Demande au service worker ce qu'il sert et ce qu'il a. */
  async look(): Promise<void> {
    const status = await ask('status');
    this.offlineReady.set(status?.complete ?? false);
    this.updateReady.set(status?.updateReady ?? false);
  }

  /** Passe à la version neuve et recharge la page. */
  async update(): Promise<void> {
    await ask('update');
    this.window?.location.reload();
  }
}

/** `null` : la page n'est pas tenue par le service worker, ou il ne répond pas. */
function ask(type: 'status' | 'update'): Promise<WorkerStatus | null> {
  const { controller } = navigator.serviceWorker;
  if (controller === null) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const late = setTimeout(() => resolve(null), ANSWER_WITHIN_MS);
    port1.onmessage = (event: MessageEvent<WorkerStatus>) => {
      clearTimeout(late);
      resolve(event.data);
    };
    controller.postMessage({ type }, [port2]);
  });
}
