import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import type { components } from './contrato';

export type Oportunidad = components['schemas']['Oportunidad'];
export type PiezaResumen = components['schemas']['PiezaResumen'];
type PaginaPiezas = components['schemas']['PaginaPiezas'];

@Injectable({ providedIn: 'root' })
export class ResumenApi {
  constructor(private http: HttpClient) {}

  oportunidades(restauranteId: string): Observable<Oportunidad[]> {
    return this.http.get<Oportunidad[]>(`${API_URL}/restaurantes/${restauranteId}/oportunidades`);
  }

  piezasRecientes(): Observable<PaginaPiezas> {
    return this.http.get<PaginaPiezas>(`${API_URL}/piezas`, { params: { tamano: 5 } });
  }
}
