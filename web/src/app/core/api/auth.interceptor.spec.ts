import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SesionService } from '../sesion/sesion.service';
import { authInterceptor } from './auth.interceptor';
import { errorInterceptor } from './error.interceptor';

// Deja que se ejecuten las promesas pendientes (la renovación de la sesión es una Promise)
const pasar = () => new Promise<void>((resolver) => setTimeout(resolver));

const sesionDeApi = (numero: number) => ({
  accessToken: `acceso-${numero}`,
  refreshToken: `refresco-${numero}`,
  expiraEn: 3600,
});

const guardarSesion = () =>
  localStorage.setItem(
    'society.sesion',
    JSON.stringify({ accessToken: 'acceso-1', refreshToken: 'refresco-1', caducaEn: Date.now() + 3600 * 1000 }),
  );

const error401 = { error: { code: 'SESION_CADUCADA', message: 'Sesión caducada.', retryable: false } };

describe('authInterceptor', () => {
  let http: HttpClient;
  let servidor: HttpTestingController;
  let irA: jasmine.Spy;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    servidor = TestBed.inject(HttpTestingController);
    irA = spyOn(TestBed.inject(Router), 'navigateByUrl');
  });

  afterEach(() => {
    servidor.verify();
    localStorage.clear();
  });

  it('añade el accessToken a las peticiones de la API', () => {
    guardarSesion();

    http.get('/api/v1/restaurantes/mio').subscribe();

    const peticion = servidor.expectOne('/api/v1/restaurantes/mio');
    expect(peticion.request.headers.get('Authorization')).toBe('Bearer acceso-1');
    peticion.flush({});
  });

  it('no añade el token a lo que no es de la API (los datos de ejemplo)', () => {
    guardarSesion();

    http.get('/datos/ficha.json').subscribe();

    const peticion = servidor.expectOne('/datos/ficha.json');
    expect(peticion.request.headers.has('Authorization')).toBeFalse();
    peticion.flush({});
  });

  it('sin sesión no añade ninguna cabecera', () => {
    http.get('/api/v1/restaurantes/mio').subscribe();

    const peticion = servidor.expectOne('/api/v1/restaurantes/mio');
    expect(peticion.request.headers.has('Authorization')).toBeFalse();
    peticion.flush({});
  });

  it('un 401 en /auth/acceso no intenta renovar: es una contraseña incorrecta', async () => {
    guardarSesion();

    const entrada = firstValueFrom(http.post('/api/v1/auth/acceso', {}));
    const peticion = servidor.expectOne('/api/v1/auth/acceso');
    expect(peticion.request.headers.has('Authorization')).toBeFalse();
    peticion.flush(
      { error: { code: 'CREDENCIALES_INCORRECTAS', message: 'Credenciales incorrectas.', retryable: false } },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expectAsync(entrada).toBeRejected();
    servidor.expectNone('/api/v1/auth/refresco');
    expect(irA).not.toHaveBeenCalled();
  });

  it('con un 401 renueva la sesión y repite la petición con el token nuevo', async () => {
    guardarSesion();

    const resultado = firstValueFrom(http.get('/api/v1/restaurantes/mio'));
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, { status: 401, statusText: 'Unauthorized' });

    const renovacion = servidor.expectOne('/api/v1/auth/refresco');
    expect(renovacion.request.body).toEqual({ refreshToken: 'refresco-1' });
    renovacion.flush(sesionDeApi(2));
    await pasar();

    const repetida = servidor.expectOne('/api/v1/restaurantes/mio');
    expect(repetida.request.headers.get('Authorization')).toBe('Bearer acceso-2');
    repetida.flush({ altaEstado: 'COMPLETADA' });

    expect(await resultado).toEqual({ altaEstado: 'COMPLETADA' });
    expect(irA).not.toHaveBeenCalled();
  });

  it('si no se puede renovar, borra la sesión y vuelve a /acceso', async () => {
    guardarSesion();

    const resultado = firstValueFrom(http.get('/api/v1/restaurantes/mio'));
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, { status: 401, statusText: 'Unauthorized' });
    servidor.expectOne('/api/v1/auth/refresco').flush(error401, { status: 401, statusText: 'Unauthorized' });

    await expectAsync(resultado).toBeRejected();
    expect(TestBed.inject(SesionService).haySesion()).toBeFalse();
    expect(irA).toHaveBeenCalledOnceWith('/acceso');
  });

  it('si la petición repetida vuelve a dar 401, no se renueva otra vez', async () => {
    guardarSesion();

    const resultado = firstValueFrom(http.get('/api/v1/restaurantes/mio'));
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, { status: 401, statusText: 'Unauthorized' });
    servidor.expectOne('/api/v1/auth/refresco').flush(sesionDeApi(2));
    await pasar();
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, { status: 401, statusText: 'Unauthorized' });

    await expectAsync(resultado).toBeRejected();
    servidor.expectNone('/api/v1/auth/refresco');
  });

  it('si dos peticiones dan 401 a la vez, la sesión se renueva una sola vez', async () => {
    guardarSesion();

    const primera = firstValueFrom(http.get('/api/v1/restaurantes/mio'));
    const segunda = firstValueFrom(http.get('/api/v1/analisis/1'));
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, { status: 401, statusText: 'Unauthorized' });
    servidor.expectOne('/api/v1/analisis/1').flush(error401, { status: 401, statusText: 'Unauthorized' });

    servidor.expectOne('/api/v1/auth/refresco').flush(sesionDeApi(2));
    await pasar();

    servidor.expectOne('/api/v1/restaurantes/mio').flush({ altaEstado: 'COMPLETADA' });
    servidor.expectOne('/api/v1/analisis/1').flush({ estado: 'EN_CURSO' });

    expect(await primera).toEqual({ altaEstado: 'COMPLETADA' });
    expect(await segunda).toEqual({ estado: 'EN_CURSO' });
  });

  it('otros errores (por ejemplo un 404) pasan sin tocar la sesión', async () => {
    guardarSesion();

    const resultado = firstValueFrom(http.get('/api/v1/analisis/1'));
    servidor.expectOne('/api/v1/analisis/1').flush(
      { error: { code: 'NO_ENCONTRADO', message: 'No existe.', retryable: false } },
      { status: 404, statusText: 'Not Found' },
    );

    await expectAsync(resultado).toBeRejected();
    servidor.expectNone('/api/v1/auth/refresco');
    expect(TestBed.inject(SesionService).haySesion()).toBeTrue();
  });
});
