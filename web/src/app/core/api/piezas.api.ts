import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, defer, of, tap } from 'rxjs';
import { API_URL } from './api.config';
import type { components } from './contrato';
import { obtenerPiezaSimulada, recordarPiezaSimulada, regenerarDiapositivaSimulada } from './piezas.simuladas';

export type Pieza = components['schemas']['Pieza'];
export type Diapositiva = components['schemas']['Diapositiva'];
export type PiezaNueva = components['schemas']['PiezaNuevaPeticion'];

type PiezaCreada = components['schemas']['PiezaCreada'];

// Piezas de contenido (S08 y S09)
@Injectable({ providedIn: 'root' })
export class PiezasApi {
  constructor(private http: HttpClient) {}

  crear(datos: PiezaNueva): Observable<PiezaCreada> {
    return this.http
      .post<PiezaCreada>(`${API_URL}/piezas`, datos)
      .pipe(tap((pieza) => recordarPiezaSimulada(pieza.id, datos)));
  }

  generar(id: string): Observable<PiezaCreada> {
    return this.http.post<PiezaCreada>(`${API_URL}/piezas/${id}/generar`, {});
  }

  // Simulado hasta SOCIETY-94; entonces: this.http.get<Pieza>(`${API_URL}/piezas/${id}`)
  obtener(id: string): Observable<Pieza> {
    return defer(() => of(obtenerPiezaSimulada(id)));
  }

  // Simulado hasta tener la ruta; entonces: this.http.post<Diapositiva>(`${API_URL}/piezas/${id}/diapositivas/${posicion}/regenerar`, { comentario })
  regenerar(id: string, posicion: number, comentario: string): Observable<Diapositiva> {
    return defer(() => of(regenerarDiapositivaSimulada(id, posicion)));
  }
}
