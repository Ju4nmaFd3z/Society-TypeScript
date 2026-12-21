import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authInterceptor } from '../api/auth.interceptor';
import { errorInterceptor } from '../api/error.interceptor';
import { altaCompletada, conSesion, sinSesion } from './guards';
import { SesionService } from './sesion.service';

// Estos tests juntan guards, interceptor y servicio: es el recorrido que hace el panel
// al recargar la página con una sesión guardada.

// Deja que se ejecuten las promesas pendientes (la renovación de la sesión es una Promise)
const pasar = () => new Promise<void>((resolver) => setTimeout(resolver));

const error401 = { error: { code: 'SESION_CADUCADA', message: 'Sesión caducada.', retryable: false } };
const respuesta401 = { status: 401, statusText: 'Unauthorized' };

// Una sesión como la que queda en localStorage al recargar la página
const guardarSesion = () =>
  localStorage.setItem(
    'society.sesion',
    JSON.stringify({ accessToken: 'acceso-caducado', refreshToken: 'refresco-1', caducaEn: Date.now() - 1000 }),
  );

describe('guards con la sesión real', () => {
  let servidor: HttpTestingController;
  let router: Router;

  // Ejecuta un guard como lo haría el router (en un contexto de inyección)
  const ejecutar = (guard: typeof conSesion) =>
    TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'acceso', children: [] }]),
      ],
    });
    servidor = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    servidor.verify();
    localStorage.clear();
  });

  it('conSesion: al recargar la página con una sesión guardada, deja pasar', () => {
    guardarSesion();

    expect(ejecutar(conSesion)).toBeTrue();
  });

  it('conSesion: sin sesión manda a /acceso', () => {
    const resultado = ejecutar(conSesion) as UrlTree;

    expect(router.serializeUrl(resultado)).toBe('/acceso');
  });

  it('altaCompletada: con el accessToken caducado, renueva la sesión y deja pasar', async () => {
    guardarSesion();

    const resultado = ejecutar(altaCompletada) as Promise<boolean | UrlTree>;

    // La API rechaza el token caducado...
    const primera = servidor.expectOne('/api/v1/restaurantes/mio');
    expect(primera.request.headers.get('Authorization')).toBe('Bearer acceso-caducado');
    primera.flush(error401, respuesta401);

    // ...el panel pide una sesión nueva con el refreshToken...
    const renovacion = servidor.expectOne('/api/v1/auth/refresco');
    expect(renovacion.request.body).toEqual({ refreshToken: 'refresco-1' });
    renovacion.flush({ accessToken: 'acceso-nuevo', refreshToken: 'refresco-2', expiraEn: 3600 });
    await pasar();

    // ...y repite la petición con el token nuevo
    const repetida = servidor.expectOne('/api/v1/restaurantes/mio');
    expect(repetida.request.headers.get('Authorization')).toBe('Bearer acceso-nuevo');
    repetida.flush({ altaEstado: 'COMPLETADA' });

    expect(await resultado).toBeTrue();
    expect(TestBed.inject(SesionService).token()).toBe('acceso-nuevo');
  });

  it('altaCompletada: si tampoco se puede renovar, borra la sesión y manda a /acceso', async () => {
    guardarSesion();

    const resultado = ejecutar(altaCompletada) as Promise<boolean | UrlTree>;
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, respuesta401);
    servidor.expectOne('/api/v1/auth/refresco').flush(error401, respuesta401);

    expect(router.serializeUrl((await resultado) as UrlTree)).toBe('/acceso');
    expect(TestBed.inject(SesionService).haySesion()).toBeFalse();
  });

  it('sinSesion: con una sesión que se puede renovar, no enseña el acceso y manda al inicio', async () => {
    guardarSesion();

    const resultado = ejecutar(sinSesion) as Promise<boolean | UrlTree>;
    servidor.expectOne('/api/v1/restaurantes/mio').flush(error401, respuesta401);
    servidor.expectOne('/api/v1/auth/refresco').flush({ accessToken: 'acceso-nuevo', refreshToken: 'refresco-2', expiraEn: 3600 });
    await pasar();
    servidor.expectOne('/api/v1/restaurantes/mio').flush({ altaEstado: 'CREADO' });

    expect(router.serializeUrl((await resultado) as UrlTree)).toBe('/alta/buscar');
  });

  it('sinSesion: sin sesión deja ver el acceso', async () => {
    expect(await ejecutar(sinSesion)).toBeTrue();
  });
});
