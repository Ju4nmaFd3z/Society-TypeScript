import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Analisis, AnalisisApi } from '../../core/api/analisis.api';
import { RestauranteApi } from '../../core/api/restaurantes.api';
import { AnalisisComponent } from './analisis.component';

type Paso = Analisis['pasos'][number];

const pasos = (...estados: Paso['estado'][]): Paso[] =>
  estados.map((estado, i) => ({
    orden: i + 1,
    fuente: (['GOOGLE_MAPS', 'WEB', 'INSTAGRAM', 'COLORES', 'FICHA_IA'] as const)[i],
    estado,
    ...(estado === 'HECHO' ? { detalle: 'Detalle del paso ' + (i + 1) } : {}),
  }));

const analisis = (estado: Analisis['estado'], p: Paso[], extra: Partial<Analisis> = {}): Analisis => ({ id: 'a1', estado, pasos: p, ...extra });

describe('AnalisisComponent', () => {
  let fixture: ComponentFixture<AnalisisComponent>;
  let api: { obtener: jasmine.Spy; cancelar: jasmine.Spy; lanzar: jasmine.Spy };
  let mio: jasmine.Spy;
  let navegar: jasmine.Spy;

  // Crea la pantalla con una API que devuelve este análisis
  function abrir(respuesta: Analisis): void {
    api.obtener.and.returnValue(of(respuesta));
    fixture = TestBed.createComponent(AnalisisComponent);
    fixture.detectChanges();
    tick(0);
    fixture.detectChanges();
  }

  const texto = (): string => fixture.nativeElement.textContent;

  function botonCon(palabras: string): HTMLButtonElement {
    const botones: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    return botones.find((b) => b.textContent?.includes(palabras))!;
  }

  beforeEach(() => {
    api = { obtener: jasmine.createSpy('obtener'), cancelar: jasmine.createSpy('cancelar'), lanzar: jasmine.createSpy('lanzar') };
    mio = jasmine.createSpy('mio');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AnalisisApi, useValue: api },
        { provide: RestauranteApi, useValue: { mio } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'a1' }) } } },
      ],
    });
    navegar = spyOn(TestBed.inject(Router), 'navigateByUrl');
  });

  it('mientras corre enseña el progreso, el tiempo, el aviso y los 5 pasos', fakeAsync(() => {
    abrir(analisis('EN_CURSO', pasos('HECHO', 'HECHO', 'EN_CURSO', 'PENDIENTE', 'PENDIENTE'), { tiempoRestanteSeg: 95 }));

    expect(texto()).toContain('2 de 5');
    expect(texto()).toContain('Quedan unos 2 min');
    expect(texto()).toContain('No salgas de la aplicación');
    expect(texto()).toContain('Google Maps');
    expect(texto()).toContain('Detalle del paso 1');
    expect(texto()).toContain('Colores y letras');
    expect(botonCon('Cancelar análisis')).toBeTruthy();

    fixture.destroy();
  }));

  it('si el análisis termina bien va a la ficha', fakeAsync(() => {
    abrir(analisis('COMPLETADO', pasos('HECHO', 'HECHO', 'HECHO', 'HECHO', 'HECHO')));

    expect(navegar).toHaveBeenCalledWith('/ficha');
  }));

  it('un análisis parcial también va a la ficha', fakeAsync(() => {
    abrir(analisis('PARCIAL', pasos('HECHO', 'HECHO', 'OMITIDO', 'HECHO', 'OMITIDO')));

    expect(navegar).toHaveBeenCalledWith('/ficha');
  }));

  it('cancelar pide confirmación y «Seguir esperando» no cancela', fakeAsync(() => {
    abrir(analisis('EN_CURSO', pasos('HECHO', 'EN_CURSO', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));

    botonCon('Cancelar análisis').click();
    fixture.detectChanges();
    expect(texto()).toContain('¿Cancelar el análisis?');

    botonCon('Seguir esperando').click();
    fixture.detectChanges();
    expect(api.cancelar).not.toHaveBeenCalled();
    expect(texto()).not.toContain('¿Cancelar el análisis?');

    fixture.destroy();
  }));

  it('al cancelar enseña solo los pasos que llegaron a terminar y el botón de reanudar', fakeAsync(() => {
    abrir(analisis('EN_CURSO', pasos('HECHO', 'EN_CURSO', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));
    api.cancelar.and.returnValue(of(analisis('CANCELADO', pasos('HECHO', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE'))));

    botonCon('Cancelar análisis').click();
    fixture.detectChanges();
    botonCon('Sí, cancelar').click();
    fixture.detectChanges();

    expect(api.cancelar).toHaveBeenCalledWith('a1');
    expect(texto()).toContain('Has cancelado el análisis');
    expect(texto()).toContain('Google Maps');
    expect(texto()).not.toContain('Tu web');
    expect(texto()).not.toContain('Colores y letras');
    expect(botonCon('Reanudar análisis')).toBeTruthy();
  }));

  it('con un error enseña lo conseguido; si no se leyó nada, lo dice', fakeAsync(() => {
    abrir(analisis('ERROR', pasos('PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));

    expect(texto()).toContain('El análisis se ha detenido');
    expect(texto()).toContain('Todavía no habíamos leído nada');
  }));

  it('reanudar pide el id del local, lanza otro análisis y lo sigue', fakeAsync(() => {
    abrir(analisis('ERROR', pasos('HECHO', 'ERROR', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));
    mio.and.returnValue(of({ restaurante: { id: 'local-1' }, altaEstado: 'ANALIZANDO' }));
    api.lanzar.and.returnValue(of({ analisisId: 'a2' }));
    api.obtener.and.returnValue(of(analisis('EN_CURSO', pasos('EN_CURSO', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE'), { id: 'a2' })));

    botonCon('Reanudar análisis').click();
    tick(0);
    fixture.detectChanges();

    expect(api.lanzar).toHaveBeenCalledWith('local-1');
    expect(navegar).toHaveBeenCalledWith('/alta/analisis/a2', { replaceUrl: true });
    expect(api.obtener).toHaveBeenCalledWith('a2');
    expect(texto()).toContain('No salgas de la aplicación');

    fixture.destroy();
  }));

  it('si no se puede reanudar, avisa', fakeAsync(() => {
    abrir(analisis('ERROR', pasos('HECHO', 'ERROR', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));
    mio.and.returnValue(throwError(() => new Error('sin red')));

    botonCon('Reanudar análisis').click();
    tick(0);
    fixture.detectChanges();

    expect(texto()).toContain('No hemos podido reanudar el análisis');
  }));

  it('si falla la consulta enseña el error con «Reintentar»', fakeAsync(() => {
    api.obtener.and.returnValue(throwError(() => new Error('sin red')));
    fixture = TestBed.createComponent(AnalisisComponent);
    fixture.detectChanges();
    tick(0);
    fixture.detectChanges();

    expect(texto()).toContain('Reintentar');
  }));

  it('al cerrar la pestaña pide confirmación solo si el análisis sigue en marcha', fakeAsync(() => {
    abrir(analisis('EN_CURSO', pasos('HECHO', 'EN_CURSO', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));
    const enMarcha = new Event('beforeunload', { cancelable: true });
    fixture.componentInstance.avisarAlSalir(enMarcha as BeforeUnloadEvent);
    expect(enMarcha.defaultPrevented).toBeTrue();
    fixture.destroy();

    abrir(analisis('ERROR', pasos('HECHO', 'ERROR', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE')));
    const parado = new Event('beforeunload', { cancelable: true });
    fixture.componentInstance.avisarAlSalir(parado as BeforeUnloadEvent);
    expect(parado.defaultPrevented).toBeFalse();
  }));
});
