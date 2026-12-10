import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { components } from '../../../core/api/contrato';
import { BotonComponent } from '../../../shared/ui/boton/boton.component';
import { TarjetaCristalComponent } from '../../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { CrearContenidoStore } from '../crear-contenido.store';

type Formato = components['schemas']['Formato'];
type TipoPieza = components['schemas']['TipoPieza'];
type Condiciones = components['schemas']['Condiciones'];

@Component({
  selector: 'app-idea',
  imports: [ReactiveFormsModule, BotonComponent, TarjetaCristalComponent],
  templateUrl: './idea.component.html',
})
export class IdeaComponent {
  private readonly store = inject(CrearContenidoStore);
  private readonly router = inject(Router);

  protected readonly formatos: readonly { valor: Formato; etiqueta: string }[] = [
    { valor: 'CARRUSEL', etiqueta: 'Carrusel' },
    { valor: 'HISTORIA', etiqueta: 'Historia' },
  ];

  protected readonly tipos: readonly { valor: TipoPieza; etiqueta: string }[] = [
    { valor: 'PLATO_ESTRELLA', etiqueta: 'Plato estrella' },
    { valor: 'NOVEDAD', etiqueta: 'Novedad' },
    { valor: 'OFERTA', etiqueta: 'Oferta' },
    { valor: 'EVENTO', etiqueta: 'Evento' },
  ];

  protected readonly camposCondiciones: readonly { campo: keyof Condiciones; etiqueta: string }[] = [
    { campo: 'precio', etiqueta: 'Precio' },
    { campo: 'fechas', etiqueta: 'Fechas' },
    { campo: 'limites', etiqueta: 'Límites' },
  ];

  protected readonly formulario: FormGroup<{
    formato: FormControl<Formato | null>;
    idea: FormControl<string>;
    tipo: FormControl<TipoPieza | null>;
    condiciones: FormGroup<{
      precio: FormControl<string>;
      fechas: FormControl<string>;
      limites: FormControl<string>;
    }>;
  }>;

  protected errores: string[] = [];

  constructor() {
    const { formato, idea, tipo, condiciones } = this.store.borrador();

    this.formulario = new FormGroup({
      formato: new FormControl(formato),
      idea: new FormControl(idea, { nonNullable: true }),
      tipo: new FormControl(tipo),
      condiciones: new FormGroup({
        precio: new FormControl(condiciones?.precio ?? '', { nonNullable: true }),
        fechas: new FormControl(condiciones?.fechas ?? '', { nonNullable: true }),
        limites: new FormControl(condiciones?.limites ?? '', { nonNullable: true }),
      }),
    });
  }

  protected get requiereCondiciones(): boolean {
    const tipo = this.formulario.controls.tipo.value;
    return tipo === 'OFERTA' || tipo === 'EVENTO';
  }

  protected continuar(): void {
    const datos = this.formulario.getRawValue();
    const idea = datos.idea.trim();
    const errores: string[] = [];
    let condiciones: Condiciones | undefined;

    if (!datos.formato) errores.push('Elige un formato.');
    if (idea.length < 10 || idea.length > 300) {
      errores.push('Escribe una idea de entre 10 y 300 caracteres.');
    }
    if (!datos.tipo) errores.push('Elige un tipo de publicación.');

    if (this.requiereCondiciones) {
      condiciones = {};

      for (const { campo, etiqueta } of this.camposCondiciones) {
        const valor = datos.condiciones[campo].trim();
        if (valor) condiciones[campo] = valor;
        if (valor.length > 120) {
          errores.push(`${etiqueta} admite como máximo 120 caracteres.`);
        }
      }

      if (Object.keys(condiciones).length === 0) {
        errores.push('Indica al menos el precio, las fechas o los límites.');
      }
    }

    this.errores = errores;
    if (errores.length > 0 || !datos.formato || !datos.tipo) return;

    this.store.guardarIdea({ formato: datos.formato, idea, tipo: datos.tipo, condiciones });
    void this.router.navigateByUrl('/crear/estetica');
  }
}
