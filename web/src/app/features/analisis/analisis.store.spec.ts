import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { Analisis, AnalisisApi } from '../../core/api/analisis.api';
import { AnalisisStore } from './analisis.store';

const paso = (orden: number, estado: Analisis['pasos'][number]['estado']): Analisis['pasos'][number] => ({
  orden,
  fuente: 'WEB',
  estado,
});

const analisis = (estado: Analisis['estado'], extra: Partial<Analisis> = {}): Analisis => ({ id: 'a1', estado, pasos: [], ...extra });

describe('AnalisisStore', () => {
  let respuestas: Observable<Analisis>[];
  let obtener: jasmine.Spy;
  let cancelar: jasmine.Spy;
  let store: AnalisisStore;

  // Cada llamada a obtener() devuelve la siguiente respuesta de la lista (la última se repite)
  function preparar(...lista: Observable<Analisis>[]): void {
    respuestas = lista;
    obtener = jasmine.createSpy('obtener').and.callFake(() => respuestas[Math.min(obtener.calls.count() - 1, respuestas.length - 1)]);
    cancelar = jasmine.createSpy('cancelar');
    TestBed.configureTestingModule({
      providers: [AnalisisStore, { provide: AnalisisApi, useValue: { obtener, cancelar } }],
    });
    store = TestBed.inject(AnalisisStore);
  }

  it('pregunta enseguida y luego cada 3 s', fakeAsync(() => {
    preparar(of(analisis('EN_CURSO')));
    store.seguir('a1');

    tick(0);
    expect(obtener).toHaveBeenCalledTimes(1);
    tick(3000);
    expect(obtener).toHaveBeenCalledTimes(2);
    tick(3000);
    expect(obtener).toHaveBeenCalledTimes(3);

    store.detener();
  }));

  it('se para al llegar a un estado terminal y guarda ese último estado', fakeAsync(() => {
    preparar(of(analisis('EN_CURSO')), of(analisis('PARCIAL')));
    store.seguir('a1');

    tick(3000);
    expect(store.analisis()?.estado).toBe('PARCIAL');
    expect(store.terminado()).toBeTrue();

    tick(9000);
    expect(obtener).toHaveBeenCalledTimes(2);
  }));

  it('cuenta los pasos terminados (hecho, omitido o con error) sobre el total', fakeAsync(() => {
    preparar(of(analisis('EN_CURSO', { pasos: [paso(1, 'HECHO'), paso(2, 'OMITIDO'), paso(3, 'ERROR'), paso(4, 'EN_CURSO'), paso(5, 'PENDIENTE')] })));
    store.seguir('a1');
    tick(0);

    expect(store.pasosTerminados()).toBe(3);
    expect(store.totalPasos()).toBe(5);

    store.detener();
  }));

  it('escribe el tiempo restante en minutos, «Casi listo…» con 0 y nada sin estimación', fakeAsync(() => {
    preparar(of(analisis('EN_CURSO', { tiempoRestanteSeg: 95 })), of(analisis('EN_CURSO', { tiempoRestanteSeg: 0 })), of(analisis('COMPLETADO')));
    store.seguir('a1');

    tick(0);
    expect(store.textoTiempo()).toBe('Quedan unos 2 min');
    tick(3000);
    expect(store.textoTiempo()).toBe('Casi listo…');
    tick(3000);
    expect(store.textoTiempo()).toBe('');
  }));

  it('si la consulta falla marca el error y deja de preguntar', fakeAsync(() => {
    preparar(throwError(() => new Error('sin red')));
    store.seguir('a1');
    tick(0);

    expect(store.hayError()).toBeTrue();
    tick(9000);
    expect(obtener).toHaveBeenCalledTimes(1);
  }));

  it('seguir otra vez borra el error y vuelve a preguntar', fakeAsync(() => {
    preparar(throwError(() => new Error('sin red')), of(analisis('EN_CURSO')));
    store.seguir('a1');
    tick(0);
    store.seguir('a1');
    tick(0);

    expect(store.hayError()).toBeFalse();
    expect(store.analisis()?.estado).toBe('EN_CURSO');

    store.detener();
  }));

  it('detener para de preguntar', fakeAsync(() => {
    preparar(of(analisis('EN_CURSO')));
    store.seguir('a1');
    tick(0);
    store.detener();

    tick(9000);
    expect(obtener).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('cancelar llama a la API, guarda el estado devuelto y deja de preguntar', fakeAsync(() => {
    preparar(of(analisis('EN_CURSO')));
    store.seguir('a1');
    tick(0);
    cancelar.and.returnValue(of(analisis('CANCELADO')));

    store.cancelar();
    expect(cancelar).toHaveBeenCalledWith('a1');
    expect(store.analisis()?.estado).toBe('CANCELADO');

    tick(9000);
    expect(obtener).toHaveBeenCalledTimes(1);
  }));
});
