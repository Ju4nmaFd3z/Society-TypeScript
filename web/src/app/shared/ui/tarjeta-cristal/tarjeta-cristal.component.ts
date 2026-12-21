import { Component, Input } from '@angular/core';

// Tarjeta de superficie sólida con tres niveles de densidad.
@Component({
  selector: 'app-tarjeta-cristal',
  template: `
    <div [class]="clases">
      <ng-content></ng-content>
    </div>
  `,
})
export class TarjetaCristalComponent {
  @Input() densidad: 'claro' | 'estandar' | 'denso' = 'estandar';
  @Input() destacada = false;
  // true cuando la tarjeta tiene que llenar el alto de su hueco (por ejemplo, una celda de un grid)
  @Input() altoCompleto = false;

  get clases(): string {
    const radio = this.destacada ? 'rounded-tarjeta-destacada' : 'rounded-tarjeta-y-campo';
    const alto = this.altoCompleto ? ' h-full' : '';
    return 'cristal-' + this.densidad + ' p-espacio-16 ' + radio + alto;
  }
}
