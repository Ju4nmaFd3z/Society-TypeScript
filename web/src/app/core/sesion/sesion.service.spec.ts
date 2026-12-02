import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SesionService } from './sesion.service';

// Deja que se ejecuten las promesas pendientes (entre la respuesta de acceso y la petición de /restaurantes/mio)
const pasar = () => new Promise<void>((resolver) => setTimeout(resolver));

describe('SesionService', () => {
  let sesion: SesionService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    sesion = TestBed.inject(SesionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('al iniciar sesión guarda el token y, con el alta completada, va al resumen', async () => {
    const entrada = sesion.iniciarSesion('local@ejemplo.es', '12345678');

    const acceso = http.expectOne('/api/v1/auth/acceso');
    expect(acceso.request.method).toBe('POST');
    expect(acceso.request.body).toEqual({ email: 'local@ejemplo.es', contrasena: '12345678' });
    acceso.flush({ accessToken: 'token-de-prueba' });

    await pasar();
    http.expectOne('/api/v1/restaurantes/mio').flush({ altaEstado: 'COMPLETADA' });
    await entrada;

    expect(sesion.haySesion()).toBeTrue();
    expect(sesion.token()).toBe('token-de-prueba');
    expect(sesion.rutaDeInicio()).toBe('/resumen');
  });

  it('al registrarse llama a /auth/registro con la versión de los términos y va a buscar el local', async () => {
    const registro = sesion.registrar('nuevo@ejemplo.es', '12345678');

    const peticion = http.expectOne('/api/v1/auth/registro');
    expect(peticion.request.body).toEqual({
      email: 'nuevo@ejemplo.es',
      contrasena: '12345678',
      terminosVersion: '1.0',
    });
    peticion.flush({ accessToken: 'token-nuevo' });

    await pasar();
    http.expectOne('/api/v1/restaurantes/mio').flush({ altaEstado: 'CREADO' });
    await registro;

    expect(sesion.altaCompletada()).toBeFalse();
    expect(sesion.rutaDeInicio()).toBe('/alta/buscar');
  });

  it('con credenciales incorrectas lanza el error y no guarda ninguna sesión', async () => {
    const entrada = sesion.iniciarSesion('nadie@ejemplo.es', 'incorrecta');

    http.expectOne('/api/v1/auth/acceso').flush(
      { error: { code: 'CREDENCIALES_INCORRECTAS', message: 'Credenciales incorrectas.', retryable: false } },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expectAsync(entrada).toBeRejected();
    expect(sesion.haySesion()).toBeFalse();
  });

  it('al completar el alta pasa a ir al resumen', () => {
    expect(sesion.altaCompletada()).toBeFalse();
    sesion.completarAlta();
    expect(sesion.altaCompletada()).toBeTrue();
    expect(sesion.rutaDeInicio()).toBe('/resumen');
  });

  it('al cerrar sesión borra el token y olvida el estado del alta', () => {
    localStorage.setItem('society.token', 'token-de-prueba');
    sesion.completarAlta();

    sesion.cerrarSesion();

    expect(sesion.haySesion()).toBeFalse();
    expect(sesion.altaCompletada()).toBeFalse();
  });
});
