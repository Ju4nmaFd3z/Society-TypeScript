import * as cheerio from 'cheerio';
import { prisma } from '../../db/prisma.js';
import { WebDemasiadoPesada, descargar, robotsPermite } from '../../utils/web-segura.js';
import { guardarCanalSiFalta } from './canales.js';
import type { ResultadoPaso } from './tipos.js';

const MAX_TEXTO = 3000;
const MAX_CSS = 5;

// Enlaces que parecen una red social pero no son el perfil del local
const NO_PERFIL = /\/(p|reel|reels|explore|accounts|share|sharer|intent|tag|stories|video)(\/|$)/i;

// Las imágenes de compartir (Facebook, WhatsApp...) no son el logo
const COMPARTIR = /share|compart|facebook|twitter|whatsapp|tripadvisor|sprite/i;

// CSS que no dice nada de la marca: iconos, animaciones, librerías, plugins de WordPress,
// normalizadores y rejillas. Gastan bytes y sus colores no son los del local.
const CSS_IGNORADO = /font-?awesome|fontello|animate|icons?|bootstrap|material|swiper|slick|aos|normalize|reset|grid|\/plugins\/|wp-includes|wp-admin|gutenberg|cookie|gdpr/i;

// Los CSS del propio diseño de la web suelen llamarse así: se leen primero
const CSS_PRINCIPAL = /style|theme|main|app|global|custom|brand|color/i;

// Usuario de Instagram o TikTok a partir de un enlace, o undefined si no es un perfil
function perfilDe(enlace: URL, dominio: 'instagram.com' | 'tiktok.com'): string | undefined {
    if (enlace.hostname !== dominio && enlace.hostname !== `www.${dominio}`) {
        return undefined;
    }
    if (NO_PERFIL.test(enlace.pathname)) {
        return undefined;
    }
    const usuario = enlace.pathname.split('/').filter(Boolean)[0]?.replace(/^@/, '');
    return usuario && /^[a-z0-9._]{1,30}$/i.test(usuario) ? usuario : undefined;
}

// Busca el logo en cascada: primero una imagen con «logo» en la cabecera,
// luego cualquiera con «logo» y por último los iconos de la página.
function buscarLogo($: cheerio.CheerioAPI): string | undefined {
    const pareceLogo = (_: number, el: any) => {
        const pistas = `${$(el).attr('src')} ${$(el).attr('alt')} ${$(el).attr('class')} ${$(el).attr('id')}`;
        return /logo|brand|marca/i.test(pistas) && !COMPARTIR.test(pistas);
    };

    const enCabecera = $('header img, nav img, a[href="/"] img').filter(pareceLogo).first().attr('src');
    const enCualquierSitio = $('img').filter(pareceLogo).first().attr('src');
    const icono = $('link[rel="apple-touch-icon"], link[rel~="icon"]').first().attr('href');
    return enCabecera ?? enCualquierSitio ?? icono;
}

// Paso 2: lee la web del local (la de su canal WEB): texto, redes, logo y CSS.
export async function pasoWeb(restauranteId: string): Promise<ResultadoPaso> {
    const canal = await prisma.canal.findFirst({
        where: { restaurante_id: restauranteId, tipo: 'WEB' },
        select: { valor: true },
    });
    if (!canal) {
        return { estado: 'OMITIDO', detalle: 'El local no tiene web' };
    }

    if (!(await robotsPermite(canal.valor))) {
        return { estado: 'OMITIDO', detalle: 'La web no permite que la lean (robots.txt)' };
    }

    let pagina: Awaited<ReturnType<typeof descargar>>;
    try {
        pagina = await descargar(canal.valor);
    } catch (error) {
        if (error instanceof WebDemasiadoPesada) {
            return { estado: 'OMITIDO', detalle: 'La web pesa más de 2 MB y no se puede leer' };
        }
        throw error;
    }
    if (pagina.estado >= 500) {
        throw new Error(`La web respondió ${pagina.estado}`);
    }
    if (pagina.estado >= 400 || !pagina.tipo.includes('html')) {
        return { estado: 'OMITIDO', detalle: 'No se pudo leer la web' };
    }

    const $ = cheerio.load(pagina.cuerpo.toString('utf-8'));
    const absoluta = (ruta?: string) => {
        try {
            return ruta ? new URL(ruta, pagina.url).toString() : undefined;
        } catch {
            return undefined;
        }
    };

    // Texto: título, descripción y encabezados. Los párrafos solo si falta texto.
    const trozos = [
        $('title').first().text(),
        $('meta[name="description"]').attr('content'),
        $('meta[property="og:description"]').attr('content'),
        ...$('h1, h2, h3').map((_, el) => $(el).text()).get(),
    ];
    if (trozos.join('').length < 300) {
        trozos.push(...$('p').map((_, el) => $(el).text()).get());
    }
    const texto = [...new Set(trozos.map((t) => t?.replace(/\s+/g, ' ').trim()).filter(Boolean))]
        .join('\n')
        .slice(0, MAX_TEXTO);

    // Redes: se recorren los enlaces y se guarda la primera de cada una
    let instagram: string | undefined;
    let tiktok: string | undefined;
    $('a[href]').each((_, el) => {
        try {
            const enlace = new URL($(el).attr('href')!, pagina.url);
            instagram ??= perfilDe(enlace, 'instagram.com');
            tiktok ??= perfilDe(enlace, 'tiktok.com');
        } catch {
            // enlace roto (mailto raro, javascript:...): se ignora
        }
    });
    if (instagram) {
        await guardarCanalSiFalta(restauranteId, 'INSTAGRAM', `@${instagram}`, 'WEB');
    }
    if (tiktok) {
        await guardarCanalSiFalta(restauranteId, 'TIKTOK', `@${tiktok}`, 'WEB');
    }

    // CSS de la propia web (sin librerías de iconos) y fuentes de Google Fonts
    const hojas = $('link[rel="stylesheet"]').map((_, el) => absoluta($(el).attr('href'))).get().filter(Boolean) as string[];
    const propias = hojas.filter((h) => !h.includes('fonts.googleapis.com') && !CSS_IGNORADO.test(h));
    const css = [...propias.filter((h) => CSS_PRINCIPAL.test(h)), ...propias.filter((h) => !CSS_PRINCIPAL.test(h))].slice(0, MAX_CSS);
    const fuentes = hojas
        .filter((h) => h.includes('fonts.googleapis.com'))
        .flatMap((h) => new URL(h).searchParams.getAll('family'))
        .flatMap((f) => f.split('|'))
        .map((f) => f.split(':')[0].replace(/\+/g, ' '));

    const logo = absoluta(buscarLogo($));

    const encontrado = [texto && 'texto', logo && 'logo', (instagram || tiktok) && 'redes', css.length > 0 && 'estilos'];
    return {
        estado: 'HECHO',
        detalle: `Web leída: ${encontrado.filter(Boolean).join(', ') || 'sin contenido útil'}`,
        datos: { url: pagina.url, texto, logo: logo ?? null, css, fuentes: [...new Set(fuentes)] },
    };
}
