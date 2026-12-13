import { Component, OnInit, inject } from '@angular/core';
import { FormControl } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ErrorSociety } from '../../../core/api/error-society';
import { PiezasApi } from '../../../core/api/piezas.api';
import { Recurso, RecursosApi } from '../../../core/api/recursos.api';
import { BotonComponent } from '../../../shared/ui/boton/boton.component';
import { CasillaComponent } from '../../../shared/ui/casilla/casilla.component';
import { TarjetaCristalComponent } from '../../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { prepararFoto } from '../../../shared/utilidades/imagen';
import { CrearContenidoStore } from '../crear-contenido.store';

interface FotoElegida {
  vistaPrevia: string;
  recursoId?: string;
  error?: string;
  pixelada?: boolean;
}

const MAX_BYTES = 10 * 1024 * 1024;
const LADO_MINIMO = 1080;

// S08 · Fotos del local
@Component({
  selector: 'app-fotos',
  imports: [RouterLink, BotonComponent, CasillaComponent, TarjetaCristalComponent],
  templateUrl: './fotos.component.html',
})
export class FotosComponent implements OnInit {
  private readonly store = inject(CrearContenidoStore);
  private readonly router = inject(Router);
  private readonly recursos = inject(RecursosApi);
  private readonly piezas = inject(PiezasApi);

  protected readonly borrador = this.store.borrador;
  protected readonly derechos = new FormControl(false);
  protected fotos: FotoElegida[] = [];
  protected subidas: Recurso[] = [];
  protected error = '';
  protected creando = false;
  private piezaId: string | null = null;

  // Cada foto es una diapositiva (D-16)
  protected get limites(): { min: number; max: number } {
    return this.borrador().formato === 'HISTORIA' ? { min: 1, max: 3 } : { min: 3, max: 5 };
  }

  protected get puedeGenerar(): boolean {
    const todasSubidas = this.fotos.every((foto) => foto.recursoId && !foto.error);
    return !this.creando && !!this.derechos.value && todasSubidas && this.fotos.length >= this.limites.min;
  }

  ngOnInit(): void {
    // Si no se pueden cargar, la pantalla sigue sirviendo para subir fotos nuevas
    this.recursos.listar().subscribe({ next: (pagina) => (this.subidas = pagina.datos) });
  }

  protected soltar(evento: DragEvent): void {
    evento.preventDefault();
    this.anadir(evento.dataTransfer?.files);
  }

  protected elegir(selector: HTMLInputElement): void {
    this.anadir(selector.files);
    selector.value = '';
  }

  protected elegirSubida(recurso: Recurso): void {
    if (this.estaElegida(recurso) || this.fotos.length >= this.limites.max) return;
    this.fotos.push({
      vistaPrevia: recurso.url,
      recursoId: recurso.id,
      pixelada: Math.min(recurso.ancho, recurso.alto) < LADO_MINIMO,
    });
  }

  protected estaElegida(recurso: Recurso): boolean {
    return this.fotos.some((foto) => foto.recursoId === recurso.id);
  }

  protected quitar(foto: FotoElegida): void {
    this.fotos = this.fotos.filter((otra) => otra !== foto);
  }

  protected async generar(): Promise<void> {
    if (!this.puedeGenerar) return;
    this.creando = true;
    this.error = '';

    try {
      // Si antes falló «generar», se reintenta con la misma pieza en vez de crear otra
      if (!this.piezaId) {
        // El guard de /crear/fotos ya garantiza que formato, tipo y referencia no son null
        const { formato, idea, tipo, condiciones, referenciaId } = this.borrador();
        const recursoIds = this.fotos.map((foto) => foto.recursoId!);
        const pieza = await firstValueFrom(
          this.piezas.crear({ formato: formato!, idea, tipo: tipo!, condiciones, referenciaId: referenciaId!, recursoIds, derechosAceptados: true }),
        );
        this.piezaId = pieza.id;
      }
      await firstValueFrom(this.piezas.generar(this.piezaId));
      void this.router.navigateByUrl('/contenido/' + this.piezaId);
    } catch (error) {
      this.error =
        error instanceof ErrorSociety && error.code === 'LIMITE_ALCANZADO'
          ? 'Has llegado al límite de 40 imágenes de hoy. Vuelve a intentarlo mañana.'
          : 'No hemos podido crear el contenido. Inténtalo de nuevo.';
    } finally {
      this.creando = false;
    }
  }

  private anadir(archivos: FileList | null | undefined): void {
    this.error = '';
    if (!this.derechos.value) {
      this.error = 'Marca primero la casilla de derechos.';
      return;
    }

    const hueco = this.limites.max - this.fotos.length;
    const nuevas = Array.from(archivos ?? []);
    if (nuevas.length > hueco) this.error = `Como mucho puedes elegir ${this.limites.max} fotos.`;
    nuevas.slice(0, hueco).forEach((archivo) => void this.subir(archivo));
  }

  // URL firmada → PUT a Storage → POST /recursos
  private async subir(archivo: File): Promise<void> {
    const foto: FotoElegida = { vistaPrevia: URL.createObjectURL(archivo) };
    this.fotos.push(foto);

    try {
      const { jpeg, ancho, alto, sha256 } = await prepararFoto(archivo);
      if (jpeg.size > MAX_BYTES) {
        foto.error = 'Pesa más de 10 MB.';
        return;
      }
      foto.pixelada = Math.min(ancho, alto) < LADO_MINIMO;

      const subida = await firstValueFrom(this.recursos.pedirSubida());
      await firstValueFrom(this.recursos.subirArchivo(subida.urlSubida, jpeg));
      const recurso = await firstValueFrom(
        this.recursos.crear({
          storagePath: subida.storagePath,
          mime: 'image/jpeg',
          ancho,
          alto,
          bytes: jpeg.size,
          sha256,
          procedencia: 'GALERIA',
          derechosAceptados: true,
        }),
      );

      // Si la foto ya estaba subida, la API devuelve el recurso que ya existía
      if (this.fotos.some((otra) => otra.recursoId === recurso.id)) {
        foto.error = 'Esta foto ya está elegida.';
        return;
      }
      foto.recursoId = recurso.id;
    } catch {
      foto.error = 'No se pudo subir. Quítala y prueba otra vez.';
    }
  }
}
