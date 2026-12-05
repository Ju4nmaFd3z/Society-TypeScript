import { Injectable, computed, signal } from '@angular/core';
import { Subscription, switchMap, takeWhile, timer } from 'rxjs';
import { Analisis, AnalisisApi } from '../../core/api/analisis.api';

const CADA_MS = 3000;

// Con uno de estos estados el análisis ya no cambia y se deja de preguntar
const ESTADOS_TERMINALES: Analisis['estado'][] = ['COMPLETADO', 'PARCIAL', 'ERROR', 'CANCELADO'];

// Estado de S03: pregunta a la API cada 3 s por el análisis hasta que termina.
// Se pide en el componente (providers), así cada pantalla empieza de cero.
@Injectable()
export class AnalisisStore {
  readonly analisis = signal<Analisis | null>(null);
  readonly hayError = signal(false);

  // Pasos ya terminados, sea cual sea el resultado: es el «3 de 5» de la barra
  readonly pasosTerminados = computed(
    () => this.analisis()?.pasos.filter((p) => p.estado === 'HECHO' || p.estado === 'OMITIDO' || p.estado === 'ERROR').length ?? 0,
  );
  readonly totalPasos = computed(() => this.analisis()?.pasos.length ?? 0);

  // «Quedan unos N min», o «Casi listo…» cuando la API dice 0. Vacío si no hay estimación.
  readonly textoTiempo = computed(() => {
    const segundos = this.analisis()?.tiempoRestanteSeg;
    if (segundos === undefined) {
      return '';
    }
    return segundos === 0 ? 'Casi listo…' : `Quedan unos ${Math.ceil(segundos / 60)} min`;
  });

  readonly terminado = computed(() => ESTADOS_TERMINALES.includes(this.analisis()?.estado as Analisis['estado']));

  private consulta: Subscription | null = null;

  constructor(private api: AnalisisApi) {}

  // Pregunta ya y luego cada 3 s. Si se llama otra vez, empieza de nuevo (switchMap/unsubscribe).
  seguir(id: string): void {
    this.detener();
    this.hayError.set(false);

    this.consulta = timer(0, CADA_MS)
      .pipe(
        switchMap(() => this.api.obtener(id)),
        // true: también emite el estado terminal, y después se para
        takeWhile((analisis) => !ESTADOS_TERMINALES.includes(analisis.estado), true),
      )
      .subscribe({
        next: (analisis) => this.analisis.set(analisis),
        error: () => this.hayError.set(true),
      });
  }

  cancelar(): void {
    const id = this.analisis()?.id;
    if (!id) {
      return;
    }
    this.api.cancelar(id).subscribe({
      next: (analisis) => {
        this.detener();
        this.analisis.set(analisis);
      },
      error: () => this.hayError.set(true),
    });
  }

  // Para de preguntar (al salir de la pantalla)
  detener(): void {
    this.consulta?.unsubscribe();
    this.consulta = null;
  }
}
