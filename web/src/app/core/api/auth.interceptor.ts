import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SesionService } from '../sesion/sesion.service';
import { API_URL } from './api.config';

// Copia de la petición con el accessToken (las peticiones no se pueden modificar, se clonan)
function conToken(req: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  // El token solo va en las peticiones a nuestra API, no en /datos/*.json ni en webs de terceros.
  // Las de /auth/ tampoco lo llevan: ahí un 401 significa «contraseña incorrecta» o
  // «refreshToken caducado», no «renueva la sesión».
  const esDeLaApi = req.url.startsWith(API_URL) && !req.url.startsWith(`${API_URL}/auth/`);
  const token = sesion.token();
  if (!esDeLaApi || token === null) {
    return next(req);
  }

  return next(conToken(req, token)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }

      // El accessToken ha caducado: se renueva y la petición se repite UNA vez
      return from(sesion.renovar()).pipe(
        switchMap((renovada) => {
          if (renovada) {
            return next(conToken(req, sesion.token()!));
          }
          // No se ha podido renovar: se borra la sesión y se vuelve a entrar
          sesion.cerrarSesion();
          router.navigateByUrl('/acceso');
          return throwError(() => error);
        }),
      );
    }),
  );
};
