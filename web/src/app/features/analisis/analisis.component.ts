import { Component, HostListener, OnDestroy, OnInit, effect } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AnalisisApi, PasoAnalisis } from '../../core/api/analisis.api';
import { RestauranteApi } from '../../core/api/restaurantes.api';
import { BotonComponent } from '../../shared/ui/boton/boton.component';
import { EstadoCargandoComponent } from '../../shared/ui/estado-cargando/estado-cargando.component';
import { EstadoErrorComponent } from '../../shared/ui/estado-error/estado-error.component';
import { AnalisisStore, pasoTerminado } from './analisis.store';

const NOMBRE_DE_PASO: Record<PasoAnalisis['fuente'], string> = {
  GOOGLE_MAPS: 'Google Maps',
  WEB: 'Tu web',
  INSTAGRAM: 'Instagram',
  COLORES: 'Colores y letras',
  FICHA_IA: 'Tu ficha',
};

// S03 · Estudiando tu local: sigue el análisis hasta que termina
@Component({
  selector: 'app-analisis',
  imports: [BotonComponent, EstadoCargandoComponent, EstadoErrorComponent],
  providers: [AnalisisStore],
  templateUrl: './analisis.component.html',
})
export class AnalisisComponent implements OnInit, OnDestroy {
  confirmandoCancelar = false;
  reanudando = false;
  errorReanudar = false;

  nombreDePaso = NOMBRE_DE_PASO;

  private id = '';

  constructor(
    protected store: AnalisisStore,
    private analisisApi: AnalisisApi,
    private restaurantes: RestauranteApi,
    private ruta: ActivatedRoute,
    private router: Router,
  ) {
    // Si el análisis termina bien (completo o parcial), se pasa a revisar la ficha
    effect(() => {
      const estado = this.store.analisis()?.estado;
      if (estado === 'COMPLETADO' || estado === 'PARCIAL') {
        this.router.navigateByUrl('/ficha');
      }
    });
  }

  ngOnInit(): void {
    this.id = this.ruta.snapshot.paramMap.get('id') ?? '';
    this.store.seguir(this.id);
  }

  ngOnDestroy(): void {
    this.store.detener();
  }

  // Al cerrar o recargar la pestaña con el análisis en marcha, el navegador pide confirmación
  @HostListener('window:beforeunload', ['$event'])
  avisarAlSalir(evento: BeforeUnloadEvent): void {
    if (this.store.analisis() && !this.store.terminado()) {
      evento.preventDefault();
    }
  }

  // Mientras corre se ven los 5 pasos; si se ha parado (error o cancelado) solo los que llegaron
  // a terminar: lo que no se ha leído no se enseña hasta que se reanude el análisis.
  pasosAMostrar(): PasoAnalisis[] {
    const pasos = this.store.analisis()?.pasos ?? [];
    if (!this.store.terminado()) {
      return pasos;
    }
    return pasos.filter(pasoTerminado);
  }

  porcentaje(): number {
    const total = this.store.totalPasos();
    if (total === 0) {
      return 0;
    }
    return (this.store.pasosTerminados() / total) * 100;
  }

  cancelar(): void {
    this.confirmandoCancelar = false;
    this.store.cancelar();
  }

  // Lanza un análisis nuevo del local y empieza a seguirlo. El id del local se pide a /restaurantes/mio.
  async reanudar(): Promise<void> {
    this.reanudando = true;
    this.errorReanudar = false;

    try {
      const mio = await firstValueFrom(this.restaurantes.mio());
      if (!mio.restaurante) {
        throw new Error('La cuenta no tiene local');
      }
      const { analisisId } = await firstValueFrom(this.analisisApi.lanzar(mio.restaurante.id));

      // La URL pasa a ser la del análisis nuevo (sin dejar la vieja en el historial)
      this.id = analisisId;
      this.router.navigateByUrl('/alta/analisis/' + analisisId, { replaceUrl: true });
      this.store.seguir(analisisId);
    } catch {
      this.errorReanudar = true;
    } finally {
      this.reanudando = false;
    }
  }

  reintentarConsulta(): void {
    this.store.seguir(this.id);
  }
}
