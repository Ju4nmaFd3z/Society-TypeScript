import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../api/auth.api';
import { RestauranteApi } from '../api/restaurantes.api';

const CLAVE = 'society.token';

@Injectable({
  providedIn: 'root',
})
export class SesionService {

  private authApi = inject(AuthApi);
  private restaurantesApi = inject(RestauranteApi);
  private alta: boolean | null = null; // null = no se sabe, true = alta hecha, false = alta no hecha

  token(): string | null {
    return localStorage.getItem(CLAVE);
  }

  haySesion(): boolean {
    return this.token() !== null;
  }

  altaCompletada(): boolean {
    return this.alta === true;
  }

  rutaDeInicio(): string {
    return this.altaCompletada() ? '/resumen' : '/alta/buscar'
  }

  // Iniciar sesión y registro de una nueva cuenta.
  // Si la API responde con error (401, 409...), lanzan un ErrorSociety (ver error.interceptor.ts).
  // firstValueFrom convierte un Observable en una Promise, para poder usar async/await
  async registrar(email: string, contrasena: string): Promise<void> {
    const sesion = await firstValueFrom(this.authApi.registro(email, contrasena));
    await this.guardarYCargarAlta(sesion.accessToken);
  }
  async iniciarSesion(email: string, contrasena: string): Promise<void> {
    const sesion = await firstValueFrom(this.authApi.acceso(email, contrasena));
    await this.guardarYCargarAlta(sesion.accessToken);
  }

  
  private async guardarYCargarAlta(token: string): Promise<void> {
    localStorage.setItem(CLAVE, token);
    await this.cargarAlta();
  }

  // Tras recargar hay token pero no sabemos el estado del alta
  async cargarAlta(): Promise<void> {
    const r = await firstValueFrom(this.restaurantesApi.mio());
    this.alta = r.altaEstado === 'COMPLETADA';
  }

   completarAlta(): void {
    this.alta = true;
  }

  cerrarSesion(): void {
    localStorage.removeItem(CLAVE);
    this.alta = null;
  }
}