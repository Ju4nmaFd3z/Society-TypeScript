import * as cheerio from 'cheerio';
import { prisma } from '../../db/prisma.js';
import { descargar, robotsPermite } from '../../utils/web-segura.js';
import { guardarCanalSiFalta } from './canales.js';
import type { ResultadoPaso } from './tipos.js';

const MAX_TEXTO = 3000;
const MAX_CSS = 5;
const MAX_ESTILOS = 200_000; // caracteres de <style> que se guardan para el paso de colores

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

// Busca el logo en cascada: primero una imagen con «logo» en la cabecera y luego
// cualquiera con «logo». Los iconos de la página van aparte: valen, pero no son el logo.
function buscarLogo($: cheerio.CheerioAPI) {
    const pareceLogo = (_: number, el: any) => {
        const pistas = `${$(el).attr('src')} ${$(el).attr('alt')} ${$(el).attr('class')} ${$(el).attr('id')}`;
        return /logo|brand|marca/i.test(pistas) && !COMPARTIR.test(pistas);
    };

    const enCabecera = $('header img, nav img, a[href="/"] img').filter(pareceLogo).first().attr('src');
    const enCualquierSitio = $('img').filter(pareceLogo).first().attr('src');
    return {
        logo: enCabecera ?? enCualquierSitio,
        icono: $('link[rel="apple-touch-icon"], link[rel~="icon"]').first().attr('href'),
        // Muchas webs llevan el logo como <svg> dentro de la página: no hay URL que guardar
        svgIncrustado: $('header svg, nav svg, a[href="/"] svg').length > 0,
    };
}

// Teléfono o WhatsApp válidos: entre 9 y 15 cifras
function soloSiEsTelefono(texto: string): boolean {
    const cifras = texto.replace(/\D/g, '').length;
    return cifras >= 9 && cifras <= 15;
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

    let pagina = await descargar(canal.valor);

    // Si la dirección con ruta da error (404...), se prueba la portada del sitio
    const origen = new URL(pagina.url).origin;
    if (pagina.estado >= 400 && pagina.estado < 500 && new URL(pagina.url).pathname !== '/') {
        if (await robotsPermite(origen)) {
            pagina = await descargar(origen);
        }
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

    // Redes y contacto: se recorren los enlaces y se guarda el primero de cada tipo
    let instagram: string | undefined;
    let tiktok: string | undefined;
    let telefono: string | undefined;
    let whatsapp: string | undefined;
    $('a[href]').each((_, el) => {
        try {
            const enlace = new URL($(el).attr('href')!, pagina.url);
            instagram ??= perfilDe(enlace, 'instagram.com');
            tiktok ??= perfilDe(enlace, 'tiktok.com');

            if (enlace.protocol === 'tel:' && soloSiEsTelefono(enlace.pathname)) {
                telefono ??= decodeURIComponent(enlace.pathname).trim();
            }
            // wa.me/34600111222 o api.whatsapp.com/send?phone=34600111222 (los enlaces de compartir no llevan número)
            const numero = enlace.hostname === 'wa.me' ? enlace.pathname : enlace.hostname === 'api.whatsapp.com' ? enlace.searchParams.get('phone') ?? '' : '';
            if (soloSiEsTelefono(numero)) {
                whatsapp ??= `+${numero.replace(/\D/g, '')}`;
            }
        } catch {
            // enlace roto (javascript:..., tel mal escrito): se ignora
        }
    });
    if (instagram) {
        await guardarCanalSiFalta(restauranteId, 'INSTAGRAM', `@${instagram}`, 'WEB');
    }
    if (tiktok) {
        await guardarCanalSiFalta(restauranteId, 'TIKTOK', `@${tiktok}`, 'WEB');
    }
    if (telefono) {
        await guardarCanalSiFalta(restauranteId, 'TELEFONO', telefono, 'WEB');
    }
    if (whatsapp) {
        await guardarCanalSiFalta(restauranteId, 'WHATSAPP', whatsapp, 'WEB');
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

    // Los <style> de la propia página: son CSS que ya tenemos, sin descargar nada más
    const estilos = $('style').map((_, el) => $(el).text()).get().join('\n').slice(0, MAX_ESTILOS);

    const hallado = buscarLogo($);
    const logo = absoluta(hallado.logo);
    const icono = absoluta(hallado.icono);

    let imagen: string | undefined;
    if (logo) {
        imagen = 'logo';
    } else if (icono) {
        imagen = hallado.svgIncrustado ? 'solo el icono (el logo está dentro de la página)' : 'icono';
    } else if (hallado.svgIncrustado) {
        imagen = 'logo dentro de la página (no se puede usar)';
    }

    const encontrado = [
        texto && 'texto',
        imagen,
        (instagram || tiktok) && 'redes',
        (telefono || whatsapp) && 'contacto',
        (css.length > 0 || estilos) && 'estilos',
    ].filter(Boolean);

    // Notas para el usuario cuando la web no se ha podido leer entera o bien
    const notas = [];
    if (pagina.truncado) {
        notas.push('La web pesa más de 2 MB y solo se ha leído el principio');
    } else if (texto.length < 200 && $('script[src]').length > 3) {
        notas.push('La web se carga con JavaScript y hay poco que leer');
    }

    return {
        estado: 'HECHO',
        detalle: `Web leída: ${encontrado.join(', ') || 'sin contenido útil'}${notas.length > 0 ? `. ${notas[0]}` : ''}`,
        datos: { url: pagina.url, texto, logo: logo ?? icono ?? null, css, estilos, fuentes: [...new Set(fuentes)] },
    };
}
