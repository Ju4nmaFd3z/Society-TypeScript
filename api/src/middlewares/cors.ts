import type { NextFunction, Request, Response } from 'express';

// El panel web (Angular) llama a la API desde el navegador, y el navegador solo lo
// permite si la API dice qué páginas pueden hacerlo (CORS). Android no lo necesita.
// Por defecto: el panel en local y el panel desplegado en Vercel.
const ORIGENES_POR_DEFECTO = ['http://localhost:4200', 'https://society-web.vercel.app'];

// CORS_ORIGENES (en Vercel o en .env) cambia la lista: orígenes separados por comas
function origenesPermitidos(): string[] {
  const configurados = process.env.CORS_ORIGENES;
  if (!configurados) {
    return ORIGENES_POR_DEFECTO;
  }
  return configurados.split(',').map((o) => o.trim()).filter(Boolean);
}

// Se monta el primero de todos, antes de las rutas y del JSON.
// Solo se responde con las cabeceras CORS si el origen está en la lista:
// con otro origen, el navegador bloquea la respuesta.
export function cors(req: Request, res: Response, next: NextFunction) {
  const origen = req.headers.origin;
  // La respuesta depende del origen: así ninguna caché reutiliza la de otro
  res.vary('Origin');

  if (!origen || !origenesPermitidos().includes(origen)) {
    next();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', origen);

  // Petición previa («preflight»): antes de un POST con JSON o con el token, el
  // navegador pregunta con OPTIONS si puede. Se responde aquí, sin pasar por requiereAuth.
  if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400'); // el navegador no vuelve a preguntar en un día
    res.status(204).end();
    return;
  }

  next();
}
