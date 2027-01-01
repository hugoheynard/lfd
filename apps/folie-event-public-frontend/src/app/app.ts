import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet],
  template: `
    <header>Folie Events</header>
    <router-outlet />
    <footer>
      <nav aria-label="Informations légales">
        <a routerLink="/mentions-legales">Mentions légales</a>
        <a routerLink="/cgu">Conditions d’utilisation</a>
        <a routerLink="/confidentialite">Confidentialité</a>
      </nav>
    </footer>
  `,
  styles: `
    /* Le pied de page reste en bas pendant qu'une page lit ses données : posé
       sous un contenu encore vide, il sauterait à l'arrivée du vrai. */
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
    }

    footer {
      margin-top: auto;
    }

    header {
      padding: var(--fold-space-lg) var(--fold-space-lg) var(--fold-space-sm);
      font-family: var(--fold-font-display);
      font-size: var(--fold-text-xl);
      font-stretch: 125%;
      font-weight: var(--site-display-weight);
      letter-spacing: var(--fold-tracking-tighter);
      line-height: var(--fold-leading-none);
      text-align: center;
      text-transform: uppercase;
    }

    nav {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--fold-space-sm) var(--fold-space-lg);
      max-width: 44rem;
      margin: 0 auto;
      padding: var(--fold-space-lg);
    }

    a {
      color: var(--fold-color-text-muted);
    }
  `,
})
export class App {}
