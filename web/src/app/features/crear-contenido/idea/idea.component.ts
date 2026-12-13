import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { components } from '../../../core/api/contrato';
import { BotonComponent } from '../../../shared/ui/boton/boton.component';
import { TarjetaCristalComponent } from '../../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { condicionesSegunTipo, textoRecortado } from '../../../shared/validadores/validadores';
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

  protected intentado = false;

  constructor() {
    const { formato, idea, tipo, condiciones } = this.store.borrador();

    this.formulario = new FormGroup(
      {
        formato: new FormControl(formato, Validators.required),
        idea: new FormControl(idea, { nonNullable: true, validators: textoRecortado(10, 300) }),
        tipo: new FormControl(tipo, Validators.required),
        condiciones: new FormGroup({
          precio: new FormControl(condiciones?.precio ?? '', { nonNullable: true }),
          fechas: new FormControl(condiciones?.fechas ?? '', { nonNullable: true }),
          limites: new FormControl(condiciones?.limites ?? '', { nonNullable: true }),
        }),
      },
      { validators: condicionesSegunTipo },
    );
  }

  protected get requiereCondiciones(): boolean {
    const tipo = this.formulario.controls.tipo.value;
    return tipo === 'OFERTA' || tipo === 'EVENTO';
  }

  protected get errores(): string[] {
    if (!this.intentado) return [];
    const { formato, idea, tipo } = this.formulario.controls;
    const errores: string[] = [];

    if (formato.invalid) errores.push('Elige un formato.');
    if (idea.invalid) errores.push('Escribe una idea de entre 10 y 300 caracteres.');
    if (tipo.invalid) errores.push('Elige un tipo de publicación.');
    if (this.formulario.hasError('sinCondiciones')) errores.push('Indica al menos el precio, las fechas o los límites.');
    if (this.formulario.hasError('condicionLarga')) errores.push('Cada condición admite como máximo 120 caracteres.');

    return errores;
  }

  protected continuar(): void {
    this.intentado = true;
    if (this.formulario.invalid) return;

    const { formato, idea, tipo, condiciones } = this.formulario.getRawValue();

    // Solo se envían las condiciones escritas, y solo si el tipo las pide
    let escritas: Condiciones | undefined;
    if (this.requiereCondiciones) {
      escritas = {};
      for (const { campo } of this.camposCondiciones) {
        const valor = condiciones[campo].trim();
        if (valor) escritas[campo] = valor;
      }
    }

    // Validators.required ya garantiza que formato y tipo no son null
    this.store.guardarIdea({ formato: formato!, idea: idea.trim(), tipo: tipo!, condiciones: escritas });
    void this.router.navigateByUrl('/crear/estetica');
  }
}
