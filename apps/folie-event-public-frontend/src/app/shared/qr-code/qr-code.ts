import { Component, computed, input } from '@angular/core';
import qrcode from 'qrcode-generator';

/** Zone de silence normative (4 modules) : sans elle, un lecteur hésite. */
const MARGIN = 4;

/** Un QR code en SVG : net à toutes les tailles, quand deux téléphones se rapprochent. */
@Component({
  selector: 'app-qr-code',
  template: `
    <svg
      [attr.viewBox]="drawing().box"
      shape-rendering="crispEdges"
      role="img"
      [attr.aria-label]="label()"
    >
      <rect class="background" width="100%" height="100%" />
      <path class="modules" [attr.d]="drawing().path" />
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 100%;
      height: auto;
    }

    /* Noir sur blanc, fixes : le contraste du code ne suit pas le thème. */
    .background {
      fill: #fff;
    }

    .modules {
      fill: #000;
    }
  `,
})
export class QrCode {
  readonly value = input.required<string>();
  readonly label = input.required<string>();

  protected readonly drawing = computed(() => {
    const code = qrcode(0, 'M');
    code.addData(this.value());
    code.make();
    const count = code.getModuleCount();
    const side = count + MARGIN * 2;
    let path = '';
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        if (code.isDark(row, column)) {
          path += `M${column + MARGIN} ${row + MARGIN}h1v1h-1z`;
        }
      }
    }
    return { box: `0 0 ${side} ${side}`, path };
  });
}
