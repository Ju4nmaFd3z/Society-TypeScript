import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../api/auth.api';
import { components } from '../api/contrato';
import { RestauranteApi } from '../api/restaurantes.api';

type Sesion = components['schemas']['Sesion'];

const CLAVE = 'society.sesion';

// Lo que se guarda en localStorage. caducaEn es la hora (en ms) a la que caduca el accessToken:
// la API manda los segundos que le quedan (expiraEn) y aquí se convierte en una hora fija.
interface SesionGuardada {
  accessToken: string;
  refreshToken: string;
  caducaEn: number;
}

@Injectable({ providedIn: 'root' })
export class SesionService {
  private authApi = inject(AuthApi);
  private restaurantesApi = inject(RestauranteApi);
  private alta: boolean | null = null; // null = no se sabe, true = alta hecha, false = alta no hecha
  private renovacion: Promise<boolean> | null = null; // la renovación en marcha, si hay una

  // Nombre del local para la cabecera del panel (null si todavía no tiene local).
  // Lo pone cargarAlta y lo actualiza la ficha cuando el usuario cambia el nombre.
  readonly nombreLocal = signal<string | null>(null);

  token(): string | null {
    return this.leer()?.accessToken ?? null;
  }

  haySesion(): boolean {
    return this.leer() !== null;
  }

  // El email va dentro del accessToken, que es un JWT de Supabase: no hace falta pedirlo a la API.
  // Un JWT son tres trozos separados por puntos (cabecera.datos.firma) y los datos van en base64url.
  email(): string | null {
    const token = this.token();
    if (token === null) {
      return null;
    }
    try {
      const datos = token.split('.')[1];
      const base64 = datos.replace(/-/g, '+').replace(/_/g, '/'); // base64url → base64 normal
      const contenido = JSON.parse(atob(base64)) as { email?: string };
      return contenido.email ?? null;
    } catch {
      return null; // un token que no se puede leer: la cabecera sale sin cuenta
    }
  }

  altaCompletada(): boolean {
    return this.alta === true;
  }

  rutaDeInicio(): string {
    if (this.altaCompletada()) {
      return '/resumen';
    }
    return '/alta/buscar';
  }

  // Iniciar sesión y registro de una nueva cuenta.
  // Si la API responde con error (401, 409...), lanzan un ErrorSociety (ver error.interceptor.ts).
  // firstValueFrom convierte un Observable en una Promise, para poder usar async/await
  async registrar(email: string, contrasena: string): Promise<void> {
    const sesion = await firstValueFrom(this.authApi.registro(email, contrasena));
    await this.guardarYCargarAlta(sesion);
  }

  async iniciarSesion(email: string, contrasena: string): Promise<void> {
    const sesion = await firstValueFrom(this.authApi.acceso(email, contrasena));
    await this.guardarYCargarAlta(sesion);
  }

  private async guardarYCargarAlta(sesion: Sesion): Promise<void> {
    this.guardar(sesion);
    await this.cargarAlta();
  }

  // Pide una sesión nueva con el refreshToken (cuando el accessToken ha caducado).
  // Devuelve true si se ha renovado y false si no se ha podido (entonces hay que volver a entrar).
  // Si varias peticiones fallan a la vez, todas esperan a la misma renovación: así el
  // refreshToken se gasta una sola vez (la API da uno nuevo en cada renovación).
  renovar(): Promise<boolean> {
    if (this.renovacion === null) {
      this.renovacion = this.pedirRenovacion();
      // Al terminar (bien o mal) se olvida, para que la próxima vez se renueve de nuevo
      this.renovacion.finally(() => {
        this.renovacion = null;
      });
    }
    return this.renovacion;
  }

  private async pedirRenovacion(): Promise<boolean> {
    const guardada = this.leer();
    if (guardada === null) {
      return false;
    }
    try {
      const sesion = await firstValueFrom(this.authApi.refresco(guardada.refreshToken));
      this.guardar(sesion);
      return true;
    } catch {
      return false;
    }
  }

  // Tras recargar hay token pero no sabemos el estado del alta
  async cargarAlta(): Promise<void> {
    const mio = await firstValueFrom(this.restaurantesApi.mio());
    this.alta = mio.altaEstado === 'COMPLETADA';
    this.nombreLocal.set(mio.restaurante?.nombre ?? null);
  }

  completarAlta(): void {
    this.alta = true;
  }

  cerrarSesion(): void {
    localStorage.removeItem(CLAVE); // borra el accessToken y el refreshToken
    this.alta = null;
    this.nombreLocal.set(null);
  }

  private guardar(sesion: Sesion): void {
    const guardada: SesionGuardada = {
      accessToken: sesion.accessToken,
      refreshToken: sesion.refreshToken,
      caducaEn: Date.now() + sesion.expiraEn * 1000,
    };
    localStorage.setItem(CLAVE, JSON.stringify(guardada));
  }

  private leer(): SesionGuardada | null {
    const texto = localStorage.getItem(CLAVE);
    if (texto === null) {
      return null;
    }
    try {
      return JSON.parse(texto) as SesionGuardada;
    } catch {
      return null; // alguien ha tocado el localStorage: se trata como si no hubiera sesión
    }
  }
}