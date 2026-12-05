import { Component, OnInit } from '@angular/core';
import { PercentPipe } from '@angular/common';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CambioFicha, Ficha, FichaApi, Origen, ResumenGoogle } from '../../core/api/ficha.api';
import { ErrorSociety } from '../../core/api/error-society';
import { RestauranteApi } from '../../core/api/restaurantes.api';
import { SesionService } from '../../core/sesion/sesion.service';
import { BotonComponent } from '../../shared/ui/boton/boton.component';
import { EstadoCargandoComponent } from '../../shared/ui/estado-cargando/estado-cargando.component';
import { EstadoErrorComponent } from '../../shared/ui/estado-error/estado-error.component';
import { BloqueFichaComponent } from './bloque-ficha/bloque-ficha.component';
import { CampoEditable, EdicionCampoComponent, ValorCampo } from './edicion-campo/edicion-campo.component';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error' }
  | { tipo: 'conDatos'; restauranteId: string; ficha: Ficha; resumenGoogle: ResumenGoogle };

type Canal = Ficha['canales'][number];

const NOMBRE_DE_CANAL: Record<Canal['tipo'], string> = {
  WEB: 'Web',
  TELEFONO: 'Teléfono',
  INSTAGRAM: 'Instagram',
  TIKTOK: 'TikTok',
  WHATSAPP: 'WhatsApp',
};

// Los bloques de la ficha, cada uno con su tamaño en el grid
type IdBloque = 'nombre' | 'descripcion' | 'valoracion' | 'tonos' | 'frase' | 'colores' | 'canales';

interface BloqueEnGrid {
  id: IdBloque;
  tamano: string;
}

const BLOQUES: IdBloque[] = ['nombre', 'descripcion', 'valoracion', 'tonos', 'frase', 'colores', 'canales'];

// Tamaños posibles (columnas × filas) a partir de tablet; en el móvil todo ocupa una columna.
// Tailwind necesita ver las clases escritas enteras, por eso no se montan con variables.
const TAMANOS = [
  'md:col-span-1 md:row-span-1',
  'md:col-span-2 md:row-span-1',
  'md:col-span-1 md:row-span-2',
  'md:col-span-2 md:row-span-2',
];

// S04 · Así te ve internet: la ficha que ha guardado el análisis
@Component({
  selector: 'app-ficha',
  imports: [PercentPipe, BotonComponent, EstadoCargandoComponent, EstadoErrorComponent, BloqueFichaComponent, EdicionCampoComponent],
  templateUrl: './ficha.component.html',
})
export class FichaComponent implements OnInit {
  estado: Estado = { tipo: 'cargando' };
  editando: CampoEditable | null = null;
  guardando = false;
  errorEdicion = '';
  confirmando = false;
  mensajeConfirmar = '';

  nombreDeCanal = NOMBRE_DE_CANAL;

  // Se sortea al cargar la ficha, no al guardar un campo: así los bloques no saltan mientras editas
  grid: BloqueEnGrid[] = [];

  constructor(
    private fichas: FichaApi,
    private restaurantes: RestauranteApi,
    private sesion: SesionService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  // La ruta /ficha no lleva el id del local: se pregunta cuál es el del usuario
  async cargar(): Promise<void> {
    this.estado = { tipo: 'cargando' };
    try {
      const mio = await firstValueFrom(this.restaurantes.mio());
      if (mio.restaurante === null) {
        // Todavía no tiene local: primero hay que darlo de alta
        this.router.navigateByUrl('/alta/buscar', { replaceUrl: true });
        return;
      }

      const restauranteId = mio.restaurante.id;
      const [ficha, resumenGoogle] = await Promise.all([
        firstValueFrom(this.fichas.obtener(restauranteId)),
        firstValueFrom(this.fichas.resumenGoogle(restauranteId)),
      ]);
      this.grid = gridAleatorio();
      this.estado = { tipo: 'conDatos', restauranteId, ficha, resumenGoogle };
      this.sesion.nombreLocal.set(ficha.nombre);
    } catch {
      this.estado = { tipo: 'error' };
    }
  }

  editar(campo: CampoEditable): void {
    this.editando = campo;
    this.errorEdicion = '';
  }

  cancelarEdicion(): void {
    if (!this.guardando) {
      this.editando = null;
    }
  }

  // Lo que se ve al abrir el lápiz. Si el campo aún está vacío, se empieza en blanco.
  valorDe(ficha: Ficha, campo: CampoEditable): ValorCampo {
    return ficha[campo] ?? '';
  }

  async guardarCampo(valor: ValorCampo): Promise<void> {
    if (this.estado.tipo !== 'conDatos' || !this.editando || this.guardando) {
      return;
    }

    this.guardando = true;
    this.errorEdicion = '';
    const cambio: CambioFicha = { version: this.estado.ficha.version, [this.editando]: valor };
    try {
      const ficha = await firstValueFrom(this.fichas.cambiar(this.estado.restauranteId, cambio));
      this.estado = { ...this.estado, ficha };
      this.sesion.nombreLocal.set(ficha.nombre); // por si ha cambiado el nombre: la cabecera lo enseña
      this.editando = null;
    } catch (error) {
      this.errorEdicion = mensajeDeError(error, 'No hemos podido guardar el cambio. Inténtalo de nuevo.');
    } finally {
      this.guardando = false;
    }
  }

  // Cada canal trae su origen; el bloque enseña el del primero (no hay ninguno si la lista está vacía)
  origenDeLosCanales(ficha: Ficha): Origen | undefined {
    if (ficha.canales.length === 0) {
      return undefined;
    }
    return ficha.canales[0].origen;
  }

  // «Todo correcto, seguir» necesita al menos el nombre y un tono
  get puedeConfirmar(): boolean {
    return this.estado.tipo === 'conDatos' && this.estado.ficha.nombre.trim() !== '' && this.estado.ficha.tonos.length > 0;
  }

  async confirmar(): Promise<void> {
    if (this.estado.tipo !== 'conDatos' || !this.puedeConfirmar || this.confirmando) {
      return;
    }

    this.confirmando = true;
    this.mensajeConfirmar = '';
    const cambio: CambioFicha = { version: this.estado.ficha.version, confirmada: true };
    try {
      await firstValueFrom(this.fichas.cambiar(this.estado.restauranteId, cambio));
      this.sesion.completarAlta();
      // replaceUrl para que «Atrás» no vuelva a la ficha ya confirmada
      this.router.navigateByUrl('/resumen', { replaceUrl: true });
    } catch (error) {
      this.mensajeConfirmar = mensajeDeError(error, 'No hemos podido confirmar tu ficha. Inténtalo de nuevo.');
    } finally {
      this.confirmando = false;
    }
  }
}

// Cada bloque en un sitio y con un tamaño al azar
function gridAleatorio(): BloqueEnGrid[] {
  const grid: BloqueEnGrid[] = [];
  for (const id of mezclar(BLOQUES)) {
    grid.push({ id, tamano: alAzar(TAMANOS) });
  }
  return grid;
}

// Devuelve una copia de la lista desordenada (Fisher-Yates: cada orden tiene la misma probabilidad)
function mezclar<T>(lista: T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const guardado = copia[i];
    copia[i] = copia[j];
    copia[j] = guardado;
  }
  return copia;
}

function alAzar<T>(lista: T[]): T {
  return lista[Math.floor(Math.random() * lista.length)];
}

// 409: la ficha ha cambiado en otro sitio (otra pestaña, el móvil) mientras se editaba
function mensajeDeError(error: unknown, mensajeNormal: string): string {
  if (error instanceof ErrorSociety && error.status === 409) {
    return 'Tu ficha ha cambiado mientras la editabas. Recarga la página para ver la última versión.';
  }
  return mensajeNormal;
}
