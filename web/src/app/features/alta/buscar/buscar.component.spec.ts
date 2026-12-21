import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AltaService, LugarRespuesta, ResultadoAlta } from '../alta.service';
import { BuscarComponent } from './buscar.component';

// Ocho locales en Málaga: llenan una página de 6 y dejan 2 para «Ver más»
const locales: LugarRespuesta[] = Array.from({ length: 8 }, (_, i) => ({
  placeId: 'loc_' + i,
  nombre: i === 0 ? 'Bar El Boquerón Dorado' : 'Bar ' + i,
  direccion: 'Calle Larios ' + i + ', Málaga',
  valoracion: 4.6,
  numResenas: 1280,
}));

// Servicio de alta de mentira: filtra locales y pagina de 6 en 6 como la API
let resultadoCrear: ResultadoAlta = { tipo: 'creado', id: 'analisis-1' };
const altaFalsa = {
  buscar: (texto: string, pageToken?: string) => {
    if (texto === 'error') {
      return throwError(() => new Error('fallo'));
    }
    const encontrados = locales.filter((l) => (l.nombre + l.direccion).toLowerCase().includes(texto.toLowerCase()));
    const inicio = Number(pageToken ?? 0);
    const fin = inicio + 6;
    return of({ resultados: encontrados.slice(inicio, fin), nextPageToken: fin < encontrados.length ? String(fin) : undefined });
  },
  crear: () => of(resultadoCrear),
};

describe('BuscarComponent', () => {
  let fixture: ComponentFixture<BuscarComponent>;

  beforeEach(() => {
    // Router con una ruta que lo acepta todo, para que la navegación no falle
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), { provide: AltaService, useValue: altaFalsa }],
    });
    resultadoCrear = { tipo: 'creado', id: 'analisis-1' };
    fixture = TestBed.createComponent(BuscarComponent);
    fixture.detectChanges();
  });

  function buscar(texto: string): void {
    fixture.componentInstance.busqueda.controls.texto.setValue(texto);
    fixture.componentInstance.buscar();
    fixture.detectChanges();
  }

  function botonCon(texto: string): HTMLButtonElement {
    const botones: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    return botones.find((boton) => boton.textContent?.includes(texto))!;
  }

  it('con menos de 3 caracteres el botón de buscar está desactivado', () => {
    fixture.componentInstance.busqueda.controls.texto.setValue('ba');
    fixture.detectChanges();
    const boton: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(boton.disabled).toBeTrue();
  });

  it('enseña las tarjetas y el resumen de resultados', () => {
    buscar('  boquerón  ');
    const texto: string = fixture.nativeElement.textContent;
    expect(texto).toContain('1 resultado en Google Maps');
    expect(texto).toContain('Bar El Boquerón Dorado');
    const tarjeta = botonCon('Bar El Boquerón Dorado');
    expect(tarjeta.querySelector('.nota')?.textContent).toContain('★ 4.6');
    expect(tarjeta.textContent).toContain('1280 reseñas');
    expect(tarjeta.getAttribute('aria-expanded')).toBe('false');
  });

  it('sin resultados enseña «No encontramos tu local»', () => {
    buscar('Sevilla');
    expect(fixture.nativeElement.textContent).toContain('No encontramos tu local');
  });

  it('si la búsqueda falla enseña el error con «Reintentar»', () => {
    buscar('error');
    const texto: string = fixture.nativeElement.textContent;
    expect(texto).toContain('Revisa tu conexión');
    expect(texto).toContain('Reintentar');
  });

  it('«Ver más resultados» añade la página siguiente al final y desaparece al acabar', () => {
    buscar('Málaga');
    expect(fixture.nativeElement.querySelectorAll('app-tarjeta-cristal').length).toBe(6);

    fixture.componentInstance.verMas();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('app-tarjeta-cristal').length).toBe(8);
    expect(fixture.nativeElement.textContent).toContain('8 resultados en Google Maps');
    expect(fixture.nativeElement.textContent).not.toContain('Ver más resultados');
  });

  it('al elegir una tarjeta pide la casilla y luego va al análisis', () => {
    const navegar = spyOn(TestBed.inject(Router), 'navigateByUrl');
    buscar('boquerón');

    botonCon('Bar El Boquerón Dorado').click();
    fixture.detectChanges();
    expect(botonCon('Es mi local').disabled).toBeTrue();

    fixture.componentInstance.confirmacion.controls.declaraGestor.setValue(true);
    fixture.detectChanges();
    expect(botonCon('Es mi local').disabled).toBeFalse();

    fixture.componentInstance.esMiLocal();
    expect(navegar.calls.mostRecent().args[0]).toMatch(/^\/alta\/analisis\/.+/);
  });

  it('si el local ya está dado de alta lo avisa', () => {
    resultadoCrear = { tipo: 'duplicado' };
    buscar('boquerón');

    botonCon('Bar El Boquerón Dorado').click();
    fixture.componentInstance.confirmacion.controls.declaraGestor.setValue(true);
    fixture.componentInstance.esMiLocal();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Este local ya está dado de alta');
  });
});
