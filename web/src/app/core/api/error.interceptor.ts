import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { components } from './contrato';
import { CodigoError, ErrorSociety } from './error-society';

type CuerpoError = components['schemas']['Error'];

// Convierte cualquier error HTTP en ErrorSociety
export const errorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(catchError((error: unknown) => throwError(() => aErrorSociety(error))));

function aErrorSociety(error: unknown): unknown {
  // Un error que no es de HTTP se deja tal cual
  if (!(error instanceof HttpErrorResponse)) {
    return error;
  }

  if (error.status === 0) {
    return new ErrorSociety(0, 'SIN_RED', 'No hay conexión con el servidor.', true);
  }

  if (esCuerpoError(error.error)) {
    const { code, message, retryable } = error.error.error;
    return new ErrorSociety(error.status, code as CodigoError, message, retryable);
  }

  return new ErrorSociety(error.status, 'INTERNO', 'Error inesperado del servidor.', false);
}

function esCuerpoError(cuerpo: unknown): cuerpo is CuerpoError {
  const posibleCuerpo = cuerpo as CuerpoError | null;
  if (posibleCuerpo === null || posibleCuerpo === undefined) {
    return false;
  }

  // Una página HTML o un cuerpo vacío no traen la propiedad error
  const error = posibleCuerpo.error;
  if (error === null || error === undefined) {
    return false;
  }

  const codeOk = typeof error.code === 'string';
  const mensajeOk = typeof error.message === 'string';
  const retryableOk = typeof error.retryable === 'boolean';
  return codeOk && mensajeOk && retryableOk;
}
