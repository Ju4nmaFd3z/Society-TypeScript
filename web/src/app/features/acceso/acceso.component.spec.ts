import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { errorInterceptor } from '../../core/api/error.interceptor';
import { SesionService } from '../../core/sesion/sesion.service';
import { AccesoComponent } from './acceso.component';

// Deja que se ejecuten las promesas pendientes (entre la respuesta de acceso y la petición de /restaurantes/mio)
const pasar = () => new Promise<void>((resolver) => setTimeout(resolver));

describe('AccesoComponent', () => {
  let http: HttpTestingController;
  let navegar: jasmine.Spy;

  beforeEach(() => {
    localStorage.clear();
    // Router con una ruta que lo acepta todo, para que la navegación no falle
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    navegar = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('con el formulario vacío muestra los errores y no llama a la API', async () => {
    const fixture = TestBed.createComponent(AccesoComponent);
    await fixture.componentInstance.enviar();
    fixture.detectChanges();

    const texto: string = fixture.nativeElement.textContent;
    expect(texto).toContain('Escribe tu correo electrónico.');
    expect(texto).toContain('Escribe tu contraseña.');
    expect(texto).toContain('tienes que aceptar los términos');
    http.expectNone('/api/v1/auth/registro');
  });

  it('inicia sesión con la API y va a la pantalla que toca según el alta', async () => {
    const acceso = TestBed.createComponent(AccesoComponent).componentInstance;

    acceso.cambiarModo('entrar');
    acceso.formulario.setValue({ correo: 'local@ejemplo.es', contrasena: '12345678', terminos: false });
    const envio = acceso.enviar();

    http.expectOne('/api/v1/auth/acceso').flush({ accessToken: 'token-de-prueba', refreshToken: 'refresco-de-prueba', expiraEn: 3600 });
    await pasar();
    http.expectOne('/api/v1/restaurantes/mio').flush({ altaEstado: 'COMPLETADA' });
    await envio;

    expect(TestBed.inject(SesionService).haySesion()).toBeTrue();
    expect(navegar).toHaveBeenCalledWith('/resumen');
  });

  it('con credenciales incorrectas enseña el error y no navega', async () => {
    const acceso = TestBed.createComponent(AccesoComponent).componentInstance;

    acceso.cambiarModo('entrar');
    acceso.formulario.setValue({ correo: 'local@ejemplo.es', contrasena: 'incorrecta', terminos: false });
    const envio = acceso.enviar();

    http.expectOne('/api/v1/auth/acceso').flush(
      { error: { code: 'CREDENCIALES_INCORRECTAS', message: 'Credenciales incorrectas.', retryable: false } },
      { status: 401, statusText: 'Unauthorized' },
    );
    await envio;

    expect(acceso.mensajeError).toContain('no son correctos');
    expect(TestBed.inject(SesionService).haySesion()).toBeFalse();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('si el correo ya tiene cuenta, pasa a «Iniciar sesión»', async () => {
    const acceso = TestBed.createComponent(AccesoComponent).componentInstance;

    acceso.formulario.setValue({ correo: 'local@ejemplo.es', contrasena: '12345678', terminos: true });
    const envio = acceso.enviar();

    http.expectOne('/api/v1/auth/registro').flush(
      { error: { code: 'DUPLICADO', message: 'Ese email ya tiene cuenta.', retryable: false } },
      { status: 409, statusText: 'Conflict' },
    );
    await envio;

    expect(acceso.modo).toBe('entrar');
    expect(acceso.mensajeError).toContain('ya tiene una cuenta');
    expect(navegar).not.toHaveBeenCalled();
  });

  it('si la API no responde, avisa de que no se ha podido conectar', async () => {
    const acceso = TestBed.createComponent(AccesoComponent).componentInstance;

    acceso.cambiarModo('entrar');
    acceso.formulario.setValue({ correo: 'local@ejemplo.es', contrasena: '12345678', terminos: false });
    const envio = acceso.enviar();

    http.expectOne('/api/v1/auth/acceso').error(new ProgressEvent('error'));
    await envio;

    expect(acceso.mensajeError).toContain('No se pudo conectar');
    expect(navegar).not.toHaveBeenCalled();
  });
});
