import { Component, EventEmitter, Input, Output } from '@angular/core';
import { EtiquetaOrigenComponent } from '../../../shared/ui/etiqueta-origen/etiqueta-origen.component';
import { TarjetaCristalComponent } from '../../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { Origen } from '../../../core/api/ficha.api';

// Único sitio donde el origen de la API se traduce al de la etiqueta
// (lo que sale de Instagram se enseña como «Tu web»: también es tuyo)
const ETIQUETA_DE_ORIGEN: Record<Origen, 'google' | 'tu-web' | 'ia' | 'tu'> = {
  GOOGLE: 'google',
  WEB: 'tu-web',
  INSTAGRAM: 'tu-web',
  IA: 'ia',
  USUARIO: 'tu',
};

// Bloque de la ficha: título, de dónde sale el dato y, si se puede cambiar, el lápiz
@Component({
  selector: 'app-bloque-ficha',
  imports: [EtiquetaOrigenComponent, TarjetaCristalComponent],
  // Ocupa toda su celda del grid, aunque la celda sea más alta que el contenido
  host: { class: 'block h-full' },
  template: `
    <app-tarjeta-cristal class="block h-full" [altoCompleto]="true">
      <div class="flex items-start justify-between gap-espacio-8">
        <div class="flex flex-col gap-espacio-6">
          <h2 class="text-etiqueta-sobretitulo-11-5 uppercase text-texto-terciario">{{ titulo }}</h2>
          @if (etiquetaOrigen) {
            <app-etiqueta-origen [origen]="etiquetaOrigen" />
          }
        </div>
        @if (editable) {
          <button type="button" class="chip cristal-claro" [attr.aria-label]="'Editar ' + titulo.toLowerCase()" (click)="editar.emit()">
            <svg class="icono size-4" viewBox="0 0 24 24"><path d="M4 20l1-4L16 5l3 3L8 19z" /></svg>
          </button>
        }
      </div>
      <div class="mt-espacio-10">
        <ng-content></ng-content>
      </div>
    </app-tarjeta-cristal>
  `,
})
export class BloqueFichaComponent {
  @Input() titulo = '';
  // undefined si el campo todavía no tiene dato (por ejemplo, si la IA no ha podido escribirlo)
  @Input() origen: Origen | undefined;
  @Input() editable = false;

  // El padre decide qué campo se abre en el modal
  @Output() editar = new EventEmitter<void>();

  get etiquetaOrigen(): 'google' | 'tu-web' | 'ia' | 'tu' | null {
    if (this.origen === undefined) {
      return null;
    }
    return ETIQUETA_DE_ORIGEN[this.origen];
  }
}
