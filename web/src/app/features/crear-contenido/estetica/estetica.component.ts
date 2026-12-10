import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ErrorSociety } from '../../../core/api/error-society';
import { Ficha, FichaApi } from '../../../core/api/ficha.api';
import { MimeReferencia, ReferenciaEstetica, ReferenciasApi } from '../../../core/api/referencias.api';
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

interface SubidaPendiente {
  archivo: File;
  mime: MimeReferencia;
  titulo: string;
  storagePath?: string;
}

const MAX_BYTES_REFERENCIA = 10 * 1024 * 1024;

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
  private readonly destroyRef = inject(DestroyRef);

  protected readonly borrador = this.store.borrador;
  protected estado: Estado = { tipo: 'cargando' };
  protected subiendo = false;
  protected errorSubida = '';
  protected subidaPendiente: SubidaPendiente | null = null;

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

  protected elegirArchivo(selector: HTMLInputElement): void {
    const archivo = selector.files?.[0];
    selector.value = '';
    if (!archivo || this.subiendo) return;

    this.errorSubida = '';
    this.subidaPendiente = null;

    const mime = archivo.type;
    if (mime !== 'image/jpeg' && mime !== 'image/png') {
      this.errorSubida = 'Elige una imagen JPEG o PNG.';
      return;
    }
    if (archivo.size === 0 || archivo.size > MAX_BYTES_REFERENCIA) {
      this.errorSubida = 'Elige una imagen que pese más de 0 bytes y hasta 10 MB.';
      return;
    }

    const titulo = archivo.name.replace(/\.[^.]+$/, '').trim().slice(0, 60);
    this.subidaPendiente = { archivo, mime, titulo: titulo || 'Mi referencia' };
    void this.subirReferencia();
  }

  protected async subirReferencia(): Promise<void> {
    const pendiente = this.subidaPendiente;
    const estado = this.estado;
    if (!pendiente || this.subiendo || estado.tipo !== 'conDatos') return;

    this.subiendo = true;
    this.errorSubida = '';

    try {
      if (!pendiente.storagePath) {
        const subida = await firstValueFrom(
          this.referenciasApi.pedirSubida(pendiente.mime).pipe(takeUntilDestroyed(this.destroyRef)),
        );
        await firstValueFrom(
          this.referenciasApi.subirArchivo(subida.urlSubida, pendiente.archivo)
            .pipe(takeUntilDestroyed(this.destroyRef)),
        );
        pendiente.storagePath = subida.storagePath;
      }

      const referencia = await firstValueFrom(
        this.referenciasApi.crear({ storagePath: pendiente.storagePath, titulo: pendiente.titulo })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      this.estado = { ...estado, referencias: [referencia, ...estado.referencias] };
      this.elegirReferencia(referencia);
      this.subidaPendiente = null;
    } catch (error) {
      this.errorSubida = 'No se pudo subir la referencia. Vuelve a intentarlo.';
      if (error instanceof ErrorSociety && error.code === 'DUPLICADO') {
        this.subidaPendiente = null;
        this.errorSubida = 'La imagen ya está guardada. Puedes elegirla en el catálogo.';
        await this.cargar();
      }
    } finally {
      this.subiendo = false;
    }
  }

  protected get puedeContinuar(): boolean {
    const { referenciaId } = this.borrador();
    return !this.subiendo
      && this.estado.tipo === 'conDatos'
      && this.estado.referencias.some((referencia) => referencia.id === referenciaId);
  }

  protected continuar(): void {
    if (this.puedeContinuar) {
      void this.router.navigateByUrl('/crear/fotos');
    }
  }
}
