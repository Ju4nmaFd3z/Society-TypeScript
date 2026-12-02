import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api/api.connfig';

const CLAVE = 'society.token';

@Injectable({
  providedIn: 'root',
})
export class SesionService {

  private http = inject(HttpClient);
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

  // Iniciar sesión y registro de una nueva cuenta
  async registrar(email: string, contrasena:string): Promise<void> {
    await this.autenticar('acceso', {email, contrasena});
  }
  async iniciarSesion(email: string, contrasena: string): Promise<void> {
    await this.autenticar('acceso', { email, contrasena });
  }

  
  private async autenticar(ruta: string, cuerpo: object): Promise<void> {
    
    // firstValueFrom convierte un Observable en una Promise, para poder usar async/await
    const r = await firstValueFrom(this.http.post<{ accessToken: string }>(`${API_URL}/auth/${ruta}`, cuerpo));
    localStorage.setItem(CLAVE, r.accessToken);
    await this.cargarAlta();

  }

  // Tras recargar hay token pero no sabemos el estado del alta
  async cargarAlta(): Promise<void> {
    const r = await firstValueFrom(this.http.get<{ altaEstado: string }>(`${API_URL}/restaurantes/mio`));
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