import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AnalisisApi } from './analisis.api';

describe('AnalisisApi', () => {
  let api: AnalisisApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(AnalisisApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('obtener pide GET /analisis/{id}', () => {
    let estado = '';
    api.obtener('a1').subscribe((analisis) => (estado = analisis.estado));

    const peticion = http.expectOne('/api/v1/analisis/a1');
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ id: 'a1', estado: 'EN_CURSO', pasos: [] });

    expect(estado).toBe('EN_CURSO');
  });

  it('cancelar hace POST /analisis/{id}/cancelar', () => {
    api.cancelar('a1').subscribe();

    const peticion = http.expectOne('/api/v1/analisis/a1/cancelar');
    expect(peticion.request.method).toBe('POST');
    peticion.flush({ id: 'a1', estado: 'CANCELADO', pasos: [] });
  });

  it('lanzar hace POST /restaurantes/{id}/analisis y devuelve el id del análisis', () => {
    let id = '';
    api.lanzar('r1').subscribe((r) => (id = r.analisisId));

    const peticion = http.expectOne('/api/v1/restaurantes/r1/analisis');
    expect(peticion.request.method).toBe('POST');
    peticion.flush({ analisisId: 'a2' });

    expect(id).toBe('a2');
  });
});
