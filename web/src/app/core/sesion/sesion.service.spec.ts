import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SesionService } from './sesion.service';

// Deja que se ejecuten las promesas pendientes (entre la respuesta de acceso y la petición de /restaurantes/mio)
const pasar = () => new Promise<void>((resolver) => setTimeout(resolver));

// Lo que devuelve la API al entrar o al renovar la sesión
const sesionDeApi = (numero: number) => ({
  accessToken: `acceso-${numero}`,
  refreshToken: `refresco-${numero}`,
  expiraEn: 3600,
});

// Deja una sesión ya guardada, como si el usuario hubiera entrado antes
const guardarSesion = () =>
  localStorage.setItem(
    'society.sesion',
    JSON.stringify({ accessToken: 'acceso-1', refreshToken: 'refresco-1', caducaEn: Date.now() + 3600 * 1000 }),
  );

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

  it('al iniciar sesión guarda los dos tokens y, con el alta completada, va al resumen', async () => {
    const entrada = sesion.iniciarSesion('local@ejemplo.es', '12345678');

    const acceso = http.expectOne('/api/v1/auth/acceso');
    expect(acceso.request.method).toBe('POST');
    expect(acceso.request.body).toEqual({ email: 'local@ejemplo.es', contrasena: '12345678' });
    acceso.flush(sesionDeApi(1));

    await pasar();
    http.expectOne('/api/v1/restaurantes/mio').flush({ altaEstado: 'COMPLETADA' });
    await entrada;

    expect(sesion.haySesion()).toBeTrue();
    expect(sesion.token()).toBe('acceso-1');

    // Se guarda también el refreshToken y la hora a la que caduca el accessToken
    const guardada = JSON.parse(localStorage.getItem('society.sesion')!);
    expect(guardada.refreshToken).toBe('refresco-1');
    expect(guardada.caducaEn).toBeGreaterThan(Date.now() + 3500 * 1000);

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
    peticion.flush(sesionDeApi(2));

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

  it('al cerrar sesión borra los tokens y olvida el estado del alta', () => {
    guardarSesion();
    sesion.completarAlta();
    expect(sesion.haySesion()).toBeTrue();

    sesion.cerrarSesion();

    expect(localStorage.getItem('society.sesion')).toBeNull();
    expect(sesion.haySesion()).toBeFalse();
    expect(sesion.altaCompletada()).toBeFalse();
  });

  it('si el localStorage tiene basura, se trata como si no hubiera sesión', () => {
    localStorage.setItem('society.sesion', 'esto no es json');

    expect(sesion.haySesion()).toBeFalse();
    expect(sesion.token()).toBeNull();
  });

  describe('renovar', () => {
    it('pide una sesión nueva con el refreshToken y guarda los tokens nuevos', async () => {
      guardarSesion();

      const renovacion = sesion.renovar();

      const peticion = http.expectOne('/api/v1/auth/refresco');
      expect(peticion.request.body).toEqual({ refreshToken: 'refresco-1' });
      peticion.flush(sesionDeApi(2));

      expect(await renovacion).toBeTrue();
      expect(sesion.token()).toBe('acceso-2');
      expect(JSON.parse(localStorage.getItem('society.sesion')!).refreshToken).toBe('refresco-2');
    });

    it('si varias peticiones renuevan a la vez, solo se llama una vez a /auth/refresco', async () => {
      guardarSesion();

      const primera = sesion.renovar();
      const segunda = sesion.renovar();

      http.expectOne('/api/v1/auth/refresco').flush(sesionDeApi(2));

      expect(await primera).toBeTrue();
      expect(await segunda).toBeTrue();
    });

    it('si el refreshToken ya no vale, devuelve false', async () => {
      guardarSesion();

      const renovacion = sesion.renovar();

      http.expectOne('/api/v1/auth/refresco').flush(
        { error: { code: 'SESION_CADUCADA', message: 'Sesión caducada.', retryable: false } },
        { status: 401, statusText: 'Unauthorized' },
      );

      expect(await renovacion).toBeFalse();
    });

    it('sin sesión guardada devuelve false y no llama a la API', async () => {
      expect(await sesion.renovar()).toBeFalse();
      http.expectNone('/api/v1/auth/refresco');
    });

    it('después de renovar se puede volver a renovar', async () => {
      guardarSesion();

      const primera = sesion.renovar();
      http.expectOne('/api/v1/auth/refresco').flush(sesionDeApi(2));
      await primera;

      // La segunda renovación usa el refreshToken nuevo, no el primero
      const segunda = sesion.renovar();
      const peticion = http.expectOne('/api/v1/auth/refresco');
      expect(peticion.request.body).toEqual({ refreshToken: 'refresco-2' });
      peticion.flush(sesionDeApi(3));
      expect(await segunda).toBeTrue();
    });
  });
});
