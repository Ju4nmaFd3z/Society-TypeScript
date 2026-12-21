import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { FichaApi, ResumenGoogle } from '../../core/api/ficha.api';
import { ReferenciaEstetica, ReferenciasApi } from '../../core/api/referencias.api';
import { RestauranteApi } from '../../core/api/restaurantes.api';
import { Oportunidad, PiezaResumen, ResumenApi } from '../../core/api/resumen.api';
import { EstadoCargandoComponent } from '../../shared/ui/estado-cargando/estado-cargando.component';
import { EstadoErrorComponent } from '../../shared/ui/estado-error/estado-error.component';
import { EtiquetaConfianzaComponent } from '../../shared/ui/etiqueta-confianza/etiqueta-confianza.component';
import { TarjetaCristalComponent } from '../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error' }
  | {
      tipo: 'conDatos';
      google: ResumenGoogle | null;
      oportunidades: Oportunidad[] | null;
      piezas: PiezaResumen[] | null;
      estilos: ReferenciaEstetica[] | null;
      hayError: boolean;
    };

function cargarSeccion<T>(peticion: Observable<T>): Promise<T | null> {
  return firstValueFrom(peticion).catch(() => null);
}

@Component({
  selector: 'app-resumen',
  imports: [
    DatePipe,
    RouterLink,
    EstadoCargandoComponent,
    EstadoErrorComponent,
    EtiquetaConfianzaComponent,
    TarjetaCristalComponent,
  ],
  styleUrl: './resumen.component.css',
  templateUrl: './resumen.component.html',
})
export class ResumenComponent implements OnInit {
  private readonly restaurantes = inject(RestauranteApi);
  private readonly fichas = inject(FichaApi);
  private readonly resumenApi = inject(ResumenApi);
  private readonly referencias = inject(ReferenciasApi);

  protected estado: Estado = { tipo: 'cargando' };

  protected readonly confianza = {
    OBSERVADO: 'observado',
    ESTIMADO: 'estimado',
    HIPOTESIS: 'hipotesis',
  } as const;

  protected readonly categorias: Record<Oportunidad['categoria'], string> = {
    PRODUCTO: 'Producto',
    EXPERIENCIA: 'Experiencia',
    NOVEDAD: 'Novedad',
    PARTICIPACION: 'Participación',
    EVENTO: 'Evento',
    FIDELIZACION: 'Fidelización',
  };

  protected readonly estadosPieza: Record<PiezaResumen['estado'], string> = {
    BORRADOR: 'Borrador',
    GENERANDO: 'Generando',
    LISTA: 'Lista',
    ERROR: 'Error',
    APROBADA: 'Aprobada',
    PUBLICANDO: 'Publicando',
    PUBLICADA: 'Publicada',
    ERROR_PUBLICACION: 'Error de publicación',
  };

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.estado = { tipo: 'cargando' };

    try {
      const { restaurante } = await firstValueFrom(this.restaurantes.mio());
      if (!restaurante) {
        this.estado = { tipo: 'error' };
        return;
      }

      const [google, oportunidades, paginaPiezas, estilos] = await Promise.all([
        cargarSeccion(this.fichas.resumenGoogle(restaurante.id)),
        cargarSeccion(this.resumenApi.oportunidades(restaurante.id)),
        cargarSeccion(this.resumenApi.piezasRecientes()),
        cargarSeccion(this.referencias.listar()),
      ]);
      this.estado = {
        tipo: 'conDatos',
        google,
        oportunidades,
        piezas: paginaPiezas?.datos ?? null,
        estilos,
        hayError: [google, oportunidades, paginaPiezas, estilos].includes(null),
      };
    } catch {
      this.estado = { tipo: 'error' };
    }
  }
}
