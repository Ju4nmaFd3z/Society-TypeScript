import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import type { components } from './contrato';

export type Pieza = components['schemas']['Pieza'];
export type Diapositiva = components['schemas']['Diapositiva'];
export type PiezaNueva = components['schemas']['PiezaNuevaPeticion'];

type PiezaCreada = components['schemas']['PiezaCreada'];

// Piezas de contenido (S08 y S09)
@Injectable({ providedIn: 'root' })
export class PiezasApi {
  constructor(private http: HttpClient) {}

  crear(datos: PiezaNueva): Observable<PiezaCreada> {
    return this.http.post<PiezaCreada>(`${API_URL}/piezas`, datos);
  }

  generar(id: string): Observable<PiezaCreada> {
    return this.http.post<PiezaCreada>(`${API_URL}/piezas/${id}/generar`, {});
  }

  obtener(id: string): Observable<Pieza> {
    return this.http.get<Pieza>(`${API_URL}/piezas/${id}`);
  }

  regenerar(id: string, posicion: number, comentario: string): Observable<Diapositiva> {
    return this.http.post<Diapositiva>(`${API_URL}/piezas/${id}/diapositivas/${posicion}/regenerar`, { comentario });
  }
}
