import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SesionService } from './sesion.service';

// Solo deja pasar a quien NO ha iniciado sesión (pantalla de acceso)
export const sinSesion: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);
  if (!sesion.haySesion()) {
    return true;
  }
  // Hay sesión guardada: se comprueba que sigue valiendo y se lleva a su pantalla de inicio
  try {
    await sesion.cargarAlta();
  } catch {
    sesion.cerrarSesion(); // token caducado o inválido
    return true;
  }
  return router.parseUrl(sesion.rutaDeInicio());
};

// Solo deja pasar a quien ha iniciado sesión
export const conSesion: CanActivateFn = () => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  if (sesion.haySesion()) {
    return true;
  }
  return router.parseUrl('/acceso');
};

// Solo deja pasar a quien ya ha dado de alta su local
export const altaCompletada: CanActivateFn = async () => {
  const sesion = inject(SesionService);
  const router = inject(Router);
  try {
    await sesion.cargarAlta();
  } catch {
    sesion.cerrarSesion();
    return router.parseUrl('/acceso');
  }
  if (sesion.altaCompletada()) {
    return true;
  }
  return router.parseUrl('/alta/buscar');
};
