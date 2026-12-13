import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, switchMap, takeWhile, timer } from 'rxjs';
import { ErrorSociety } from '../../core/api/error-society';
import { Diapositiva, Pieza, PiezasApi } from '../../core/api/piezas.api';
import { BotonComponent } from '../../shared/ui/boton/boton.component';
import { CampoCristalComponent } from '../../shared/ui/campo-cristal/campo-cristal.component';
import { EstadoCargandoComponent } from '../../shared/ui/estado-cargando/estado-cargando.component';
import { EstadoErrorComponent } from '../../shared/ui/estado-error/estado-error.component';
import { TarjetaCristalComponent } from '../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { textoRecortado } from '../../shared/validadores/validadores';

type Estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'conDatos'; pieza: Pieza };

const MAX_CAMBIOS = 3;

const NOMBRE_ESTADO: Record<Diapositiva['estado'], string> = {
  PENDIENTE: 'Pendiente',
  GENERANDO: 'Generando',
  GENERADA: 'Generada',
  ERROR: 'Error',
};

const MENSAJE_ERROR: Record<NonNullable<Diapositiva['error']>, string> = {
  MODERACION: 'La imagen no cumple las normas del proveedor. Pide un cambio para probar otra.',
  PROVEEDOR_NO_DISPONIBLE: 'El generador de imágenes no está disponible. Pide un cambio para reintentarlo.',
  INTERNO: 'No hemos podido generar esta diapositiva. Pide un cambio para reintentarlo.',
};

// S09 · Contenido creado
@Component({
  selector: 'app-contenido-creado',
  imports: [RouterLink, BotonComponent, CampoCristalComponent, EstadoCargandoComponent, EstadoErrorComponent, TarjetaCristalComponent],
  templateUrl: './contenido-creado.component.html',
})
export class ContenidoCreadoComponent implements OnInit {
  private readonly piezas = inject(PiezasApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  private consulta?: Subscription;

  protected readonly nombreEstado = NOMBRE_ESTADO;
  protected readonly mensajeError = MENSAJE_ERROR;
  protected readonly maxCambios = MAX_CAMBIOS;
  protected readonly cambio = new FormControl('', textoRecortado(3, 300));
  protected estado: Estado = { tipo: 'cargando' };
  protected actual = 1;
  protected errorCambio = '';

  ngOnInit(): void {
    this.seguir();
  }

  // Sin WebSocket: se consulta cada 3 s mientras algo se genera y se para sola al terminar
  protected seguir(): void {
    this.consulta?.unsubscribe();
    this.consulta = timer(0, 3000)
      .pipe(
        switchMap(() => this.piezas.obtener(this.id)),
        takeWhile((pieza) => enMarcha(pieza), true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (pieza) => (this.estado = { tipo: 'conDatos', pieza }),
        error: () => (this.estado = { tipo: 'error' }),
      });
  }

  protected enCurso(pieza: Pieza): number {
    const generadas = pieza.diapositivas.filter((diapositiva) => diapositiva.estado === 'GENERADA').length;
    return Math.min(generadas + 1, pieza.diapositivas.length);
  }

  protected todasGeneradas(pieza: Pieza): boolean {
    return pieza.diapositivas.length > 0 && pieza.diapositivas.every((diapositiva) => diapositiva.estado === 'GENERADA');
  }

  // La API solo admite cambios con la pieza LISTA (D-17)
  protected puedeCambiar(pieza: Pieza, diapositiva: Diapositiva): boolean {
    return pieza.estado === 'LISTA' && diapositiva.estado !== 'GENERANDO' && diapositiva.regeneracionesUsadas < MAX_CAMBIOS;
  }

  protected regenerar(): void {
    this.errorCambio = '';
    if (this.cambio.invalid) {
      this.errorCambio = 'Cuenta el cambio en 3 a 300 caracteres.';
      return;
    }

    this.piezas.regenerar(this.id, this.actual, (this.cambio.value ?? '').trim()).subscribe({
      next: () => {
        this.cambio.reset('');
        this.seguir();
      },
      error: (error) => {
        this.errorCambio =
          error instanceof ErrorSociety && error.code === 'LIMITE_ALCANZADO'
            ? 'Esta diapositiva ya no admite más cambios o has llegado a las 40 imágenes de hoy.'
            : 'No hemos podido pedir el cambio. Inténtalo de nuevo.';
      },
    });
  }

  protected publicar(): void {
    void this.router.navigateByUrl(`/contenido/${this.id}/publicar`);
  }
}

function enMarcha(pieza: Pieza): boolean {
  return pieza.estado === 'GENERANDO' || pieza.diapositivas.some((diapositiva) => diapositiva.estado === 'GENERANDO');
}
