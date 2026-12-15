/** Ce qu'un onglet apprend aux autres : une lecture ajoutée, ou des lectures parties. */
export type TabNews = 'added' | 'removed' | 'sent';

/**
 * **Deux onglets, une seule file** : un envoi à la fois par session de
 * comptage, et chacun apprend ce que l'autre a fait.
 *
 * Un navigateur sans Web Locks peut envoyer deux fois la même lecture : le
 * serveur ne la compte qu'une, par son `scanId`. Sans `BroadcastChannel`, un
 * onglet n'apprend le travail de l'autre qu'à son prochain envoi.
 */
export class TabLink {
  private readonly name: string;
  private readonly channel: BroadcastChannel | null;

  constructor(sessionId: string, heard: (news: TabNews) => void) {
    this.name = `lfd-folie-shop-scans:${sessionId}`;
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(this.name);
    if (this.channel !== null) {
      this.channel.onmessage = ({ data }: MessageEvent<unknown>): void => {
        if (data === 'added' || data === 'removed' || data === 'sent') {
          heard(data);
        }
      };
    }
  }

  /** Attend que l'autre onglet ait fini, puis garde la place le temps de `work`. */
  async alone(work: () => Promise<void>): Promise<void> {
    const locks: unknown = Reflect.get(navigator, 'locks');
    if (locks === undefined) {
      await work();
      return;
    }
    await navigator.locks.request(this.name, work);
  }

  tell(news: TabNews): void {
    this.channel?.postMessage(news);
  }

  close(): void {
    this.channel?.close();
  }
}
