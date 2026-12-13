import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import type { components } from './contrato';

export type Recurso = components['schemas']['Recurso'];
export type RecursoPeticion = components['schemas']['RecursoPeticion'];

type SubidaRespuesta = components['schemas']['SubidaRespuesta'];
type PaginaRecursos = components['schemas']['PaginaRecursos'];

// Fotos del local (S08)
@Injectable({ providedIn: 'root' })
export class RecursosApi {
  constructor(private http: HttpClient) {}

  // Las fotos del local siempre van en JPEG: se convierten en el navegador antes de subirlas
  pedirSubida(): Observable<SubidaRespuesta> {
    return this.http.post<SubidaRespuesta>(`${API_URL}/recursos/subida`, { destino: 'RECURSO', mime: 'image/jpeg' });
  }

  // La imagen va directa a Storage para no pasar por Vercel, que corta a 4,5 MB
  subirArchivo(urlSubida: string, archivo: Blob): Observable<string> {
    return this.http.put(urlSubida, archivo, { headers: { 'Content-Type': archivo.type }, responseType: 'text' });
  }

  crear(datos: RecursoPeticion): Observable<Recurso> {
    return this.http.post<Recurso>(`${API_URL}/recursos`, datos);
  }

  listar(): Observable<PaginaRecursos> {
    return this.http.get<PaginaRecursos>(`${API_URL}/recursos`, { params: { naturaleza: 'REAL', tamano: 20 } });
  }
}
