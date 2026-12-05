import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SesionService } from '../../sesion/sesion.service';
import { NAVEGACION_PANEL } from '../navegacion-panel';

/**
 * Marco del panel web: cabecera, barra lateral y área de contenido.
 * Las páginas se pintan en el `router-outlet` del área de contenido.
 */
@Component({
  selector: 'app-panel-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './panel-layout.component.html',
})
export class PanelLayoutComponent {
  private sesion = inject(SesionService);

  protected readonly navegacion = NAVEGACION_PANEL;

  // El local y la cuenta de verdad, sacados de la sesión
  protected readonly nombreLocal = this.sesion.nombreLocal;

  protected get cuenta(): string {
    return this.sesion.email() ?? '';
  }

  protected get inicialCuenta(): string {
    return this.cuenta.charAt(0).toUpperCase();
  }
}
