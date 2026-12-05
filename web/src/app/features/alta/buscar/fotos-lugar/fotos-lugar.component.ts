import { Component, Input, OnInit } from '@angular/core';
import { AltaService, Atribucion, FotoLugar } from '../../alta.service';

// Las fotos de un local en su tarjeta de búsqueda (hasta 3), con sus autores debajo,
// que Google obliga a enseñar
@Component({
  selector: 'app-fotos-lugar',
  template: `
    @if (fotos.length > 0) {
      <div class="flex gap-espacio-6">
        @for (url of urls; track $index) {
          <div class="aspect-square flex-1 overflow-hidden rounded-tarjeta-y-campo bg-tinta/5">
            @if (url) {
              <img [src]="url" [alt]="'Foto de ' + nombre" class="size-full object-cover" />
            }
          </div>
        }
      </div>

      @if (autores.length > 0) {
        <p class="mt-espacio-6 text-cuerpo-pequeno-11-5 text-texto-terciario">
          Fotos:
          @for (autor of autores; track autor.nombre; let ultimo = $last) {
            @if (autor.uri) {
              <a [href]="autor.uri" target="_blank" rel="noopener" class="underline">{{ autor.nombre }}</a>
            } @else {
              {{ autor.nombre }}
            }
            @if (!ultimo) {
              ,
            }
          }
        </p>
      }
    }
  `,
})
export class FotosLugarComponent implements OnInit {
  @Input() fotos: FotoLugar[] = [];
  @Input() nombre = '';

  // Una URL por foto; null mientras llega (se ve el hueco gris)
  urls: (string | null)[] = [];
  autores: Atribucion[] = [];

  constructor(private alta: AltaService) {}

  ngOnInit(): void {
    this.autores = autoresSinRepetir(this.fotos);

    for (let i = 0; i < this.fotos.length; i++) {
      this.urls.push(null);
      this.alta.urlDeFoto(this.fotos[i].name).subscribe({
        next: (url) => {
          this.urls[i] = url;
        },
        // Si una foto falla se queda el hueco gris: la tarjeta sirve igual sin ella
        error: () => {},
      });
    }
  }
}

// Varias fotos suelen ser del mismo autor (el propio local): se nombra una vez
function autoresSinRepetir(fotos: FotoLugar[]): Atribucion[] {
  const autores: Atribucion[] = [];
  for (const foto of fotos) {
    for (const atribucion of foto.atribuciones) {
      const yaEsta = autores.some((autor) => autor.nombre === atribucion.nombre);
      if (!yaEsta) {
        autores.push(atribucion);
      }
    }
  }
  return autores;
}
