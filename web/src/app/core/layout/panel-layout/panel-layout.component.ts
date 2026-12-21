import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { SesionService } from '../../sesion/sesion.service';
import { NAVEGACION_PANEL } from '../navegacion-panel';

/**
 * Marco del panel web: navegación, cuenta y área de contenido.
 * Las páginas se pintan en el `router-outlet` del área de contenido.
 */
@Component({
  selector: 'app-panel-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  styleUrl: './panel-layout.component.css',
  templateUrl: './panel-layout.component.html',
})
export class PanelLayoutComponent {
  private sesion = inject(SesionService);
  private router = inject(Router);

  protected readonly navegacion = NAVEGACION_PANEL;

  // El título de la cabecera es el data.titulo de la ruta activa, que ya tienen todas las del panel
  protected readonly titulo = toSignal(
    this.router.events.pipe(
      filter((evento) => evento instanceof NavigationEnd),
      map(() => this.tituloActual()),
    ),
    { initialValue: this.tituloActual() },
  );

  // El local y la cuenta de verdad, sacados de la sesión
  protected readonly nombreLocal = this.sesion.nombreLocal;

  protected get cuenta(): string {
    return this.sesion.email() ?? '';
  }

  protected get inicialCuenta(): string {
    return this.cuenta.charAt(0).toUpperCase();
  }

  private tituloActual(): string {
    let ruta = this.router.routerState.snapshot.root;
    while (ruta.firstChild) ruta = ruta.firstChild;
    return ruta.data['titulo'] ?? '';
  }
}
