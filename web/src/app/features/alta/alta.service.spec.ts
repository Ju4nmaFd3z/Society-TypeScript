import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { errorInterceptor } from '../../core/api/error.interceptor';
import { AltaService, ResultadoAlta } from './alta.service';

const peticion = { origen: 'GOOGLE', googlePlaceId: 'loc_0', declaraGestor: true } as const;

describe('AltaService', () => {
  let alta: AltaService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    alta = TestBed.inject(AltaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('busca con q y pageToken y deja las tarjetas sin foto', () => {
    let nombres: string[] = [];
    alta.buscar('boquerón', 'p2').subscribe((r) => (nombres = r.resultados.map((l) => l.nombre)));

    const peticionHttp = http.expectOne((r) => r.url === '/api/v1/places/search');
    expect(peticionHttp.request.params.get('q')).toBe('boquerón');
    expect(peticionHttp.request.params.get('pageToken')).toBe('p2');
    peticionHttp.flush({
      resultados: [{ placeId: 'loc_0', nombre: 'Bar Uno', fotos: [{ name: 'places/x/photos/y', atribuciones: [] }] }],
    });

    expect(nombres).toEqual(['Bar Uno']);
  });

  it('crea el local, lanza su análisis y devuelve el id del análisis', () => {
    let resultado: ResultadoAlta | undefined;
    alta.crear(peticion).subscribe((r) => (resultado = r));

    const creacion = http.expectOne('/api/v1/restaurantes');
    expect(creacion.request.body).toEqual(peticion);
    creacion.flush({ id: 'local-1' });

    http.expectOne('/api/v1/restaurantes/local-1/analisis').flush({ analisisId: 'analisis-1' });

    expect(resultado).toEqual({ tipo: 'creado', id: 'analisis-1' });
  });

  it('un 409 al crear es duplicado y no lanza ningún análisis', () => {
    let resultado: ResultadoAlta | undefined;
    alta.crear(peticion).subscribe((r) => (resultado = r));

    http.expectOne('/api/v1/restaurantes').flush(
      { error: { code: 'DUPLICADO', message: 'Ya tienes un local.', retryable: false } },
      { status: 409, statusText: 'Conflict' },
    );

    expect(resultado).toEqual({ tipo: 'duplicado' });
  });

  it('cualquier otro fallo es error', () => {
    let resultado: ResultadoAlta | undefined;
    alta.crear(peticion).subscribe((r) => (resultado = r));

    http.expectOne('/api/v1/restaurantes').flush('caído', { status: 500, statusText: 'Server Error' });

    expect(resultado).toEqual({ tipo: 'error' });
  });

  it('si el local se crea pero el análisis no se puede lanzar, es error', () => {
    let resultado: ResultadoAlta | undefined;
    alta.crear(peticion).subscribe((r) => (resultado = r));

    http.expectOne('/api/v1/restaurantes').flush({ id: 'local-1' });
    http.expectOne('/api/v1/restaurantes/local-1/analisis').flush('caído', { status: 503, statusText: 'Unavailable' });

    expect(resultado).toEqual({ tipo: 'error' });
  });
});
