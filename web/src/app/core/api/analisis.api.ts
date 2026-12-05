import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import { components } from './contrato';

export type Analisis = components['schemas']['Analisis'];
export type PasoAnalisis = components['schemas']['PasoAnalisis'];

// Llamadas al análisis del local (S03)
@Injectable({ providedIn: 'root' })
export class AnalisisApi {
  constructor(private http: HttpClient) {}

  // Estado, pasos y tiempo restante. La pantalla lo pide cada 3 s.
  obtener(id: string): Observable<Analisis> {
    return this.http.get<Analisis>(`${API_URL}/analisis/${id}`);
  }

  cancelar(id: string): Observable<Analisis> {
    return this.http.post<Analisis>(`${API_URL}/analisis/${id}/cancelar`, {});
  }

  // Crea un análisis nuevo del local y devuelve su id (202)
  lanzar(restauranteId: string): Observable<{ analisisId: string }> {
    return this.http.post<{ analisisId: string }>(`${API_URL}/restaurantes/${restauranteId}/analisis`, {});
  }
}
