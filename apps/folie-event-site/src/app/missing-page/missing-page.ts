import { Component } from '@angular/core';
import { FoldCalloutComponent } from 'fold-ng';

@Component({
  selector: 'app-missing-page',
  imports: [FoldCalloutComponent],
  template: `
    <main>
      <h1>Page introuvable</h1>
      <fold-callout>Cette soirée n’existe pas, ou n’est plus en ligne.</fold-callout>
    </main>
  `,
  styles: `
    main {
      max-width: 44rem;
      margin: 0 auto;
      padding: var(--fold-space-lg);
    }
  `,
})
export class MissingPage {}
