import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import robotsParser from 'robots-parser';

// Leer la web de un local sin riesgos: solo direcciones públicas,
// máximo 10 s y 2 MB por descarga (si pesa más, se lee el principio) y respetando robots.txt.

const MS_MAXIMOS = 10_000;
const BYTES_MAXIMOS = 2 * 1024 * 1024;
const NOMBRE_ROBOT = 'SocietyBot';

// IPs de redes privadas, locales o reservadas
const IP_PRIVADA = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1?$|::ffff:|f[cd]|fe80)/i;

// Comprueba que la URL es http(s) y que su dominio apunta a IPs públicas
async function validarUrl(texto: string): Promise<URL> {
    const url = new URL(texto);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('Solo se leen webs http o https');
    }

    const host = url.hostname.replace(/^\[|\]$/g, '');
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((r) => r.address);

    if (ips.some((ip) => IP_PRIVADA.test(ip))) {
        throw new Error('La web apunta a una red privada');
    }
    return url;
}

// GET con límite de tiempo y de peso. Las redirecciones se siguen a mano
// (hasta 3) para validar también cada destino.
export interface Descarga {
    url: string;
    tipo: string;
    estado: number;
    cuerpo: Buffer;
    truncado: boolean; // true si pesaba más de 2 MB y solo se ha leído el principio
}

export async function descargar(texto: string): Promise<Descarga> {
    let actual = texto;

    for (let i = 0; i < 4; i++) {
        const url = await validarUrl(actual);
        const respuesta = await fetch(url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(MS_MAXIMOS),
            headers: { 'User-Agent': `${NOMBRE_ROBOT}/1.0` },
        });

        const destino = respuesta.headers.get('location');
        if (respuesta.status >= 300 && respuesta.status < 400 && destino) {
            actual = new URL(destino, url).toString();
            continue;
        }

        // Se lee por trozos. Al llegar a 2 MB se deja de leer y nos quedamos con el
        // principio, que es donde está lo útil (el <head>). El break cierra la descarga.
        const trozos: Buffer[] = [];
        let bytes = 0;
        let truncado = false;
        for await (const trozo of respuesta.body ?? []) {
            const faltan = BYTES_MAXIMOS - bytes;
            trozos.push(Buffer.from(trozo).subarray(0, faltan));
            bytes += trozo.length;
            if (bytes > BYTES_MAXIMOS) {
                truncado = true;
                break;
            }
        }
        return {
            url: url.toString(),
            tipo: respuesta.headers.get('content-type') ?? '',
            estado: respuesta.status,
            cuerpo: Buffer.concat(trozos),
            truncado,
        };
    }
    throw new Error('Demasiadas redirecciones');
}

// ¿Deja el robots.txt de la web entrar en esta URL? Si no hay robots.txt
// (o no se puede leer) se presume que sí.
export async function robotsPermite(texto: string): Promise<boolean> {
    try {
        const direccion = `${new URL(texto).origin}/robots.txt`;
        const robots = await descargar(direccion);
        if (robots.estado !== 200) {
            return true;
        }
        return robotsParser(direccion, robots.cuerpo.toString('utf-8')).isAllowed(texto, NOMBRE_ROBOT) !== false;
    } catch {
        return true;
    }
}
