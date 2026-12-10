import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TarjetaCristalComponent } from '../../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { CrearContenidoStore } from '../crear-contenido.store';

@Component({
  selector: 'app-fotos',
  imports: [RouterLink, TarjetaCristalComponent],
  template: `
    <section class="mx-auto flex w-full max-w-xl flex-col gap-espacio-16">
      <header>
        <a
          routerLink="/crear/estetica"
          class="text-cuerpo-secundario-12-5 font-bold text-azul underline"
        >← Volver a Estética</a>
        <p class="mt-espacio-8 text-etiqueta-sobretitulo-11-5 uppercase text-texto-terciario">
          Idea · Estética · Local
        </p>
        <h1 class="mt-espacio-8 font-display text-titulo-pantalla-24 text-tinta">
          Fotos de tu local
        </h1>
      </header>

      <app-tarjeta-cristal>
        <h2 class="font-display text-titulo-cifra-22 text-tinta">Tu idea</h2>
        <p class="mt-espacio-6 whitespace-pre-wrap text-tinta">{{ borrador().idea }}</p>
        <p class="mt-espacio-8 text-cuerpo-secundario-12-5 text-texto-secundario">
          {{ borrador().formato === 'CARRUSEL' ? 'Carrusel' : 'Historia' }} · Referencia elegida
        </p>
      </app-tarjeta-cristal>
    </section>
  `,
})
export class FotosComponent {
  protected readonly borrador = inject(CrearContenidoStore).borrador;
}
