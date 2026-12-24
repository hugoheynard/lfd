import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet],
  template: `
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
