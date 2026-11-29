import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { StaffPermission, StaffRoleView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { StaffRolesService } from '../../../admin/roles/staff-roles.service';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Ce que l'équipe peut faire pour commander : des droits, pas des réglages
 * (`documentation/commandes/passation/plan-qui-commande-et-comment.md`, § 2.3).
 */
export const TEAM_GESTURES: readonly {
  readonly key: string;
  readonly label: string;
  readonly permission: StaffPermission;
}[] = [
  { key: 'place', label: 'Commander pour un client', permission: 'b2b_place_order:write' },
  { key: 'offer', label: 'Offrir une commande', permission: 'b2b_offer_order:write' },
  { key: 'counter', label: 'Retrait immédiat', permission: 'handover_counter:write' },
  {
    key: 'counter-account',
    label: 'Au compte, au comptoir',
    permission: 'b2b_counter_accounts:write',
  },
  {
    key: 'limit',
    label: 'Passer outre une limite',
    permission: 'lfc_product_limit_override:write',
  },
  { key: 'waiver', label: 'Dérogation à l’heure limite', permission: 'b2b_order_waivers:write' },
];

/**
 * **L'équipe** — un tableau rôle × geste, en lecture, sur « Qui commande »
 * (§ 3.5 du plan). Lu sur les rôles (`GET /admin/staff-roles`), dont le
 * serveur a déjà résolu les permissions : l'écran ne les recalcule pas. Les
 * rôles archivés n'y sont pas. Posé seulement pour qui lit `staff_access`,
 * le droit de la route ; les droits se modifient à l'écran des rôles.
 */
@Component({
  selector: 'app-ordering-team-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    RouterLink,
  ],
  templateUrl: './ordering-team-card.html',
})
export class OrderingTeamCard {
  private readonly service = inject(StaffRolesService);

  protected readonly state = signal<LoadState>('loading');
  private readonly roles = signal<readonly StaffRoleView[]>([]);

  protected readonly rows = computed(() => this.roles().filter((role) => role.archivedAt === null));

  protected readonly columns: readonly FoldTableColumn<StaffRoleView>[] = [
    { key: 'role', label: 'Rôle', value: (role) => role.label },
    ...TEAM_GESTURES.map((gesture) => ({
      key: gesture.key,
      label: gesture.label,
      align: 'center' as const,
      value: (role: StaffRoleView) => (role.permissions.includes(gesture.permission) ? '✓' : '—'),
    })),
  ];

  protected readonly rowKey = (role: StaffRoleView): string => role.key;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.roles.set(await this.service.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
