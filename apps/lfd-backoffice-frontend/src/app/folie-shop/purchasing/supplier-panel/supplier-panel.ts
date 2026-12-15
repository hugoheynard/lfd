import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { FolieShopSupplierDetails } from '@lfd/backoffice-contracts';
import {
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PanelGesture } from '../data/gestures';
import { SuppliersService } from '../data/suppliers.service';
import { SupplierForm } from '../supplier-form/supplier-form';

/** **Déclarer un fournisseur**, en panneau. Ferme sur son identifiant. */
@Component({
  selector: 'app-supplier-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldPanelBodyComponent, FoldPanelHeaderComponent, SupplierForm],
  templateUrl: './supplier-panel.html',
  styleUrl: './supplier-panel.scss',
})
export class SupplierPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SuppliersService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  async declare(details: FolieShopSupplierDetails): Promise<void> {
    await this.gesture.run('Le fournisseur n’a pas pu être créé.', async () => {
      const { id } = await sentOnce(this.intents, 'declare-supplier', (key) =>
        this.api.declare(details, key),
      );
      this.ref.close(id);
    });
  }
}
