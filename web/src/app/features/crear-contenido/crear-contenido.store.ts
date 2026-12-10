import { Injectable, signal } from '@angular/core';
import type { components } from '../../core/api/contrato';

type PiezaNueva = components['schemas']['PiezaNuevaPeticion'];

type DatosIdea = Pick<PiezaNueva, 'formato' | 'idea' | 'tipo' | 'condiciones'>;

interface BorradorCreacion {
  formato: DatosIdea['formato'] | null;
  idea: string;
  tipo: DatosIdea['tipo'] | null;
  condiciones?: DatosIdea['condiciones'];
  referenciaId: PiezaNueva['referenciaId'] | null;
}

@Injectable()
export class CrearContenidoStore {
  private readonly estado = signal<BorradorCreacion>({
    formato: null,
    idea: '',
    tipo: null,
    referenciaId: null,
  });

  readonly borrador = this.estado.asReadonly();

  guardarIdea(datos: DatosIdea): void {
    this.estado.update((borrador) => ({ ...borrador, ...datos }));
  }

  guardarReferencia(referenciaId: PiezaNueva['referenciaId']): void {
    this.estado.update((borrador) => ({ ...borrador, referenciaId }));
  }
}
