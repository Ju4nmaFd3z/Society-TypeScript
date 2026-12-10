import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import type { components } from './contrato';

export type ReferenciaEstetica = components['schemas']['ReferenciaEstetica'];
export type MimeReferencia = components['schemas']['Mime'];

type SubidaRespuesta = components['schemas']['SubidaRespuesta'];
type ReferenciaPeticion = components['schemas']['ReferenciaPeticion'];

@Injectable({ providedIn: 'root' })
export class ReferenciasApi {
  constructor(private http: HttpClient) {}

  listar(): Observable<ReferenciaEstetica[]> {
    return this.http.get<ReferenciaEstetica[]>(`${API_URL}/referencias-esteticas`);
  }

  pedirSubida(mime: MimeReferencia): Observable<SubidaRespuesta> {
    return this.http.post<SubidaRespuesta>(`${API_URL}/recursos/subida`, {
      destino: 'REFERENCIA',
      mime,
    });
  }

  subirArchivo(urlSubida: string, archivo: File): Observable<string> {
    return this.http.put(urlSubida, archivo, {
      headers: { 'Content-Type': archivo.type },
      responseType: 'text',
    });
  }

  crear(datos: ReferenciaPeticion): Observable<ReferenciaEstetica> {
    return this.http.post<ReferenciaEstetica>(`${API_URL}/referencias-esteticas`, datos);
  }
}
