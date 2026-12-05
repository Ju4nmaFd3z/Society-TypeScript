import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import robotsParser from 'robots-parser';

// Leer la web de un local sin riesgos: solo direcciones públicas,
// máximo 10 s y 2 MB por descarga (si pesa más, se lee el principio) y respetando robots.txt.

const MS_MAXIMOS = 10_000;
const BYTES_MAXIMOS = 2 * 1024 * 1024;
const MAX_REDIRECCIONES = 3;
const NOMBRE_ROBOT = 'SocietyBot';

// Redes privadas, locales o reservadas: nunca se descarga nada de ellas.
// Así nadie puede usar «la web de su local» para que el servidor lea nuestra red interna.
const REDES_PRIVADAS = new BlockList();
REDES_PRIVADAS.addSubnet('0.0.0.0', 8, 'ipv4');
REDES_PRIVADAS.addSubnet('10.0.0.0', 8, 'ipv4');
REDES_PRIVADAS.addSubnet('100.64.0.0', 10, 'ipv4');
REDES_PRIVADAS.addSubnet('127.0.0.0', 8, 'ipv4'); // localhost
REDES_PRIVADAS.addSubnet('169.254.0.0', 16, 'ipv4'); // metadatos de la nube
REDES_PRIVADAS.addSubnet('172.16.0.0', 12, 'ipv4');
REDES_PRIVADAS.addSubnet('192.168.0.0', 16, 'ipv4');
REDES_PRIVADAS.addAddress('::', 'ipv6');
REDES_PRIVADAS.addAddress('::1', 'ipv6'); // localhost
REDES_PRIVADAS.addSubnet('fc00::', 7, 'ipv6');
REDES_PRIVADAS.addSubnet('fe80::', 10, 'ipv6');

function esIpPrivada(ip: string): boolean {
    // Una IPv4 escrita como IPv6 (::ffff:10.0.0.1) se rechaza siempre: una web normal no la usa
    if (ip.toLowerCase().startsWith('::ffff:')) {
        return true;
    }
    const tipo = isIP(ip) === 6 ? 'ipv6' : 'ipv4';
    return REDES_PRIVADAS.check(ip, tipo);
}

// Las IPs a las que apunta el dominio (o la propia IP, si la URL ya es una IP)
async function ipsDe(host: string): Promise<string[]> {
    if (isIP(host)) {
        return [host];
    }
    const direcciones = await lookup(host, { all: true });
    return direcciones.map((direccion) => direccion.address);
}

// Comprueba que la URL es http(s) y que su dominio apunta a IPs públicas
async function validarUrl(texto: string): Promise<URL> {
    const url = new URL(texto);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('Solo se leen webs http o https');
    }

    // Una IPv6 en una URL va entre corchetes: http://[::1]/
    const host = url.hostname.replace('[', '').replace(']', '');
    const ips = await ipsDe(host);
    if (ips.some(esIpPrivada)) {
        throw new Error('La web apunta a una red privada');
    }
    return url;
}

// Lee el cuerpo por trozos hasta 2 MB. Si pesa más, se queda con el principio,
// que es donde está lo útil (el <head>), y deja de descargar.
async function leerHastaElLimite(cuerpo: Response['body']): Promise<{ cuerpo: Buffer; truncado: boolean }> {
    const trozos: Buffer[] = [];
    let bytesLeidos = 0;

    for await (const trozo of cuerpo ?? []) {
        const caben = BYTES_MAXIMOS - bytesLeidos;
        trozos.push(Buffer.from(trozo).subarray(0, caben));
        bytesLeidos += trozo.length;

        if (bytesLeidos > BYTES_MAXIMOS) {
            return { cuerpo: Buffer.concat(trozos), truncado: true }; // salir del bucle cierra la descarga
        }
    }
    return { cuerpo: Buffer.concat(trozos), truncado: false };
}

export interface Descarga {
    url: string; // la dirección final, después de seguir las redirecciones
    tipo: string;
    estado: number;
    cuerpo: Buffer;
    truncado: boolean; // true si pesaba más de 2 MB y solo se ha leído el principio
}

// GET con límite de tiempo y de peso. Las redirecciones se siguen a mano
// (hasta 3) para validar también cada destino.
export async function descargar(texto: string): Promise<Descarga> {
    let direccion = texto;

    for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
        const url = await validarUrl(direccion);
        const respuesta = await fetch(url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(MS_MAXIMOS),
            headers: { 'User-Agent': `${NOMBRE_ROBOT}/1.0` },
        });

        const destino = respuesta.headers.get('location');
        const esRedireccion = respuesta.status >= 300 && respuesta.status < 400;
        if (esRedireccion && destino) {
            direccion = new URL(destino, url).toString();
            continue;
        }

        const { cuerpo, truncado } = await leerHastaElLimite(respuesta.body);
        return {
            url: url.toString(),
            tipo: respuesta.headers.get('content-type') ?? '',
            estado: respuesta.status,
            cuerpo,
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

        const reglas = robotsParser(direccion, robots.cuerpo.toString('utf-8'));
        // isAllowed devuelve undefined si la URL no es de ese sitio: entonces no nos prohíbe nada
        return reglas.isAllowed(texto, NOMBRE_ROBOT) !== false;
    } catch {
        return true;
    }
}
