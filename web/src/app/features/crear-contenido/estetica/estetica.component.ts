import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Ficha, FichaApi } from '../../../core/api/ficha.api';
import { ReferenciaEstetica, ReferenciasApi } from '../../../core/api/referencias.api';
import { RestauranteApi } from '../../../core/api/restaurantes.api';
import { BotonComponent } from '../../../shared/ui/boton/boton.component';
import { EstadoCargandoComponent } from '../../../shared/ui/estado-cargando/estado-cargando.component';
import { EstadoErrorComponent } from '../../../shared/ui/estado-error/estado-error.component';
import { TarjetaCristalComponent } from '../../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { CrearContenidoStore } from '../crear-contenido.store';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error' }
  | { tipo: 'conDatos'; ficha: Ficha; referencias: ReferenciaEstetica[] };

@Component({
  selector: 'app-estetica',
  imports: [
    RouterLink,
    BotonComponent,
    EstadoCargandoComponent,
    EstadoErrorComponent,
    TarjetaCristalComponent,
  ],
  templateUrl: './estetica.component.html',
})
export class EsteticaComponent implements OnInit {
  private readonly store = inject(CrearContenidoStore);
  private readonly router = inject(Router);
  private readonly restaurantes = inject(RestauranteApi);
  private readonly fichas = inject(FichaApi);
  private readonly referenciasApi = inject(ReferenciasApi);

  protected readonly borrador = this.store.borrador;
  protected estado: Estado = { tipo: 'cargando' };

  ngOnInit(): void {
    const { formato, tipo } = this.borrador();
    if (formato === null || tipo === null) {
      void this.router.navigateByUrl('/crear/idea', { replaceUrl: true });
      return;
    }

    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.estado = { tipo: 'cargando' };

    try {
      const [ficha, referencias] = await Promise.all([
        this.cargarFicha(),
        firstValueFrom(this.referenciasApi.listar()),
      ]);
      this.estado = { tipo: 'conDatos', ficha, referencias };
    } catch {
      this.estado = { tipo: 'error' };
    }
  }

  private async cargarFicha(): Promise<Ficha> {
    const { restaurante } = await firstValueFrom(this.restaurantes.mio());
    if (restaurante === null) {
      throw new Error('No hay un local asociado a la sesión.');
    }
    return firstValueFrom(this.fichas.obtener(restaurante.id));
  }

  protected elegirReferencia(referencia: ReferenciaEstetica): void {
    this.store.guardarReferencia(referencia.id);
  }

  protected get puedeContinuar(): boolean {
    const { referenciaId } = this.borrador();
    return this.estado.tipo === 'conDatos'
      && this.estado.referencias.some((referencia) => referencia.id === referenciaId);
  }

  protected continuar(): void {
    if (this.puedeContinuar) {
      void this.router.navigateByUrl('/crear/fotos');
    }
  }
}
