import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SesionService } from '../../core/sesion/sesion.service';
import { Ficha } from '../../core/api/ficha.api';
import { FichaComponent } from './ficha.component';

function datos(cambios: Partial<Ficha> = {}) {
  const ficha: Ficha = {
    nombre: 'Bar El Boquerón Dorado',
    descripcionCorta: 'Pescaíto frito y tapas.',
    tonos: ['Cercano', 'Tradicional'],
    fraseEjemplo: '¿Te pongo una ración?',
    colores: [{ nombre: 'Dorado rótulo', hex: '#E3A72F', origen: 'GOOGLE', editado: false }],
    tipografias: [{ rol: 'TITULOS', familia: 'Playfair Display', coincidencia: 0.82, origen: 'WEB' }],
    canales: [{ tipo: 'WEB', origen: 'GOOGLE', valor: 'https://boqueron-dorado.es' }],
    origenPorCampo: {
      nombre: 'GOOGLE',
      descripcionCorta: 'IA',
      tonos: 'IA',
      fraseEjemplo: 'IA',
      colores: 'IA',
      tipografias: 'WEB',
      canales: 'GOOGLE',
    },
    version: 1,
    origenAlta: 'GOOGLE',
    altaEstado: 'PENDIENTE_CONFIRMAR',
    ...cambios,
  };
  return ficha;
}

describe('FichaComponent', () => {
  let fixture: ComponentFixture<FichaComponent>;

  beforeEach(() => {
    // Router con una ruta que lo acepta todo, para que la navegación no falle
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(FichaComponent);
    fixture.detectChanges();
  });

  const base = '/api/v1/restaurantes';
  const fichaUrl = base + '/local/ficha';

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function responder(cambios: Partial<Ficha> = {}): void {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(base + '/mio').flush({ restaurante: { id: 'local' } });
    tick();
    http.expectOne(fichaUrl).flush(datos(cambios));
    http.expectOne(base + '/local/resumen-google').flush(
      cambios.origenAlta === 'MANUAL' ? { disponible: false } : { disponible: true, valoracion: 4.6, numResenas: 1280 },
    );
    tick();
    fixture.detectChanges();
  }

  function texto(): string {
    return fixture.nativeElement.textContent;
  }

  function boton(etiqueta: string): HTMLButtonElement {
    const botones: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    return botones.find((b) => b.getAttribute('aria-label') === etiqueta || b.textContent?.includes(etiqueta))!;
  }

  it('enseña los bloques con su origen, la valoración y lápiz solo en lo editable', fakeAsync(() => {
    responder();
    expect(texto()).toContain('Bar El Boquerón Dorado');
    expect(texto()).toContain('★ 4.6 · 1280 reseñas');
    expect(texto()).toContain('Google');
    expect(texto()).toContain('Conectar Instagram');
    expect(fixture.nativeElement.querySelectorAll('button[aria-label^="Editar"]').length).toBe(4);
  }));

  it('con el alta manual avisa en lugar de enseñar la valoración', fakeAsync(() => {
    responder({ origenAlta: 'MANUAL' });
    expect(texto()).toContain('Diste de alta tu local a mano');
    expect(texto()).not.toContain('★');
  }));

  it('edita el nombre, lo marca como tuyo, confirma y va al resumen', fakeAsync(() => {
    const sesion = TestBed.inject(SesionService);
    const navegar = spyOn(TestBed.inject(Router), 'navigateByUrl');
    responder();

    boton('Editar tu local').click();
    fixture.detectChanges();
    const dialogo: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialogo.getAttribute('aria-modal')).toBe('true');

    const campo: HTMLInputElement = dialogo.querySelector('input')!;
    campo.value = '  Bar El Boquerón  ';
    campo.dispatchEvent(new Event('input'));
    boton('Guardar').click();
    const edicion = TestBed.inject(HttpTestingController).expectOne({ method: 'PATCH', url: fichaUrl });
    expect(edicion.request.body).toEqual({ version: 1, nombre: 'Bar El Boquerón' });
    edicion.flush(datos({ version: 2, nombre: 'Bar El Boquerón', origenPorCampo: { nombre: 'USUARIO' } }));
    tick();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(texto()).toContain('Bar El Boquerón');
    expect(texto()).toContain('Tú');

    boton('Todo correcto, seguir').click();
    const confirmar = TestBed.inject(HttpTestingController).expectOne({ method: 'PATCH', url: fichaUrl });
    expect(confirmar.request.body).toEqual({ version: 2, confirmada: true });
    confirmar.flush(datos({ version: 3, altaEstado: 'COMPLETADA' }));
    tick();
    expect(sesion.altaCompletada()).toBeTrue();
    expect(navegar).toHaveBeenCalledWith('/resumen', { replaceUrl: true });
  }));

  it('el modal no guarda un nombre de una letra', fakeAsync(() => {
    responder();
    boton('Editar tu local').click();
    fixture.detectChanges();

    const campo: HTMLInputElement = fixture.nativeElement.querySelector('[role="dialog"] input');
    campo.value = 'B';
    campo.dispatchEvent(new Event('input'));
    boton('Guardar').click();
    fixture.detectChanges();

    expect(texto()).toContain('El nombre necesita al menos 2 caracteres.');
  }));

  it('Escape cierra el modal sin guardar', fakeAsync(() => {
    responder();
    boton('Editar cómo hablas').click();
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  }));

  it('sin tonos no deja seguir', fakeAsync(() => {
    responder({ tonos: [] });
    expect(boton('Todo correcto, seguir').disabled).toBeTrue();
    expect(texto()).toContain('al menos un tono');
  }));

  it('si la carga falla enseña el error con «Reintentar»', fakeAsync(() => {
    TestBed.inject(HttpTestingController).expectOne(base + '/mio').flush(null, { status: 500, statusText: 'Error' });
    tick(500);
    fixture.detectChanges();
    expect(texto()).toContain('Reintentar');
  }));
});
