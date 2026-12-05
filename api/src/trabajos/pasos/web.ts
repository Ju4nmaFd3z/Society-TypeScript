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
    const primerTramo = enlace.pathname.split('/').find((tramo) => tramo !== '');
    const usuario = primerTramo?.replace(/^@/, '');
    const esUsuarioValido = usuario !== undefined && /^[a-z0-9._]{1,30}$/i.test(usuario);
    return esUsuarioValido ? usuario : undefined;
}

// Una imagen parece el logo si su dirección, su texto alternativo, su clase o su id
// dicen «logo», «brand» o «marca», y no es un botón de compartir
function pareceLogo(imagen: cheerio.Cheerio<any>): boolean {
    const pistas = [imagen.attr('src'), imagen.attr('alt'), imagen.attr('class'), imagen.attr('id')].join(' ');
    return /logo|brand|marca/i.test(pistas) && !COMPARTIR.test(pistas);
}

// La dirección de la primera imagen que parece el logo, entre las que encuentra el selector
function primerLogo($: cheerio.CheerioAPI, selector: string): string | undefined {
    for (const elemento of $(selector).toArray()) {
        const imagen = $(elemento);
        if (pareceLogo(imagen)) {
            return imagen.attr('src');
        }
    }
    return undefined;
}

// Busca el logo en cascada: primero una imagen con «logo» en la cabecera y luego
// cualquiera con «logo». Los iconos de la página van aparte: valen, pero no son el logo.
function buscarLogo($: cheerio.CheerioAPI) {
    const enCabecera = primerLogo($, 'header img, nav img, a[href="/"] img');
    const enCualquierSitio = primerLogo($, 'img');

    return {
        logo: enCabecera ?? enCualquierSitio,
        icono: $('link[rel="apple-touch-icon"], link[rel~="icon"]').first().attr('href'),
        // Muchas webs llevan el logo como <svg> dentro de la página: no hay URL que guardar
        svgIncrustado: $('header svg, nav svg, a[href="/"] svg').length > 0,
    };
}

// Los <style> de la propia página: son CSS que ya tenemos, sin descargar nada más
function estilosDeLaPagina($: cheerio.CheerioAPI): string {
    const estilos: string[] = [];
    $('style').each((_, elemento) => {
        estilos.push($(elemento).text());
    });
    return estilos.join('\n').slice(0, MAX_ESTILOS);
}

// Teléfono o WhatsApp válidos: entre 9 y 15 cifras
function soloSiEsTelefono(texto: string): boolean {
    const cifras = texto.replace(/\D/g, '').length;
    return cifras >= 9 && cifras <= 15;
}

// Convierte un enlace relativo en absoluto (con la dirección de la página), o undefined si no sirve
export function urlAbsoluta(ruta: string | undefined, paginaUrl: string): string | undefined {
    if (!ruta) {
        return undefined;
    }
    try {
        return new URL(ruta, paginaUrl).toString();
    } catch {
        return undefined;
    }
}

// Texto: título, descripción y encabezados. Los párrafos solo si falta texto.
// Se limpian los espacios y se quitan los vacíos y los repetidos.
export function textoDeLaPagina($: cheerio.CheerioAPI): string {
    const trozos: (string | undefined)[] = [
        $('title').first().text(),
        $('meta[name="description"]').attr('content'),
        $('meta[property="og:description"]').attr('content'),
    ];
    $('h1, h2, h3').each((_, el) => {
        trozos.push($(el).text());
    });

    const hayPocoTexto = trozos.join('').length < 300;
    if (hayPocoTexto) {
        $('p').each((_, el) => {
            trozos.push($(el).text());
        });
    }

    const sinRepetidos = new Set<string>();
    for (const trozo of trozos) {
        const limpio = (trozo ?? '').replace(/\s+/g, ' ').trim();
        if (limpio !== '') {
            sinRepetidos.add(limpio);
        }
    }
    return [...sinRepetidos].join('\n').slice(0, MAX_TEXTO);
}

// Lo que se encuentra en los enlaces de la web: el primero de cada tipo
export interface Contactos {
    instagram?: string;
    tiktok?: string;
    telefono?: string;
    whatsapp?: string;
}

function abrirEnlace(href: string, paginaUrl: string): URL | undefined {
    try {
        return new URL(href, paginaUrl);
    } catch {
        return undefined; // javascript:..., enlace roto
    }
}

// Teléfono de un enlace tel:+34 600 111 222, o undefined si no lo es
function telefonoDe(enlace: URL): string | undefined {
    if (enlace.protocol !== 'tel:' || !soloSiEsTelefono(enlace.pathname)) {
        return undefined;
    }
    try {
        return decodeURIComponent(enlace.pathname).trim();
    } catch {
        return undefined; // tel mal escrito
    }
}

// wa.me/34600111222 o api.whatsapp.com/send?phone=34600111222 (los enlaces de compartir no llevan número)
function whatsappDe(enlace: URL): string | undefined {
    let numero = '';
    if (enlace.hostname === 'wa.me') {
        numero = enlace.pathname;
    } else if (enlace.hostname === 'api.whatsapp.com') {
        numero = enlace.searchParams.get('phone') ?? '';
    }
    return soloSiEsTelefono(numero) ? `+${numero.replace(/\D/g, '')}` : undefined;
}

// Redes y contacto: se recorren los enlaces y se guarda el primero de cada tipo
export function contactosDe($: cheerio.CheerioAPI, paginaUrl: string): Contactos {
    const contactos: Contactos = {};

    $('a[href]').each((_, el) => {
        const enlace = abrirEnlace($(el).attr('href')!, paginaUrl);
        if (!enlace) {
            return;
        }
        contactos.instagram ||= perfilDe(enlace, 'instagram.com');
        contactos.tiktok ||= perfilDe(enlace, 'tiktok.com');
        contactos.telefono ||= telefonoDe(enlace);
        contactos.whatsapp ||= whatsappDe(enlace);
    });
    return contactos;
}

async function guardarContactos(restauranteId: string, contactos: Contactos): Promise<void> {
    if (contactos.instagram) {
        await guardarCanalSiFalta(restauranteId, 'INSTAGRAM', `@${contactos.instagram}`, 'WEB');
    }
    if (contactos.tiktok) {
        await guardarCanalSiFalta(restauranteId, 'TIKTOK', `@${contactos.tiktok}`, 'WEB');
    }
    if (contactos.telefono) {
        await guardarCanalSiFalta(restauranteId, 'TELEFONO', contactos.telefono, 'WEB');
    }
    if (contactos.whatsapp) {
        await guardarCanalSiFalta(restauranteId, 'WHATSAPP', contactos.whatsapp, 'WEB');
    }
}

// Direcciones de todas las hojas de estilo que enlaza la página
function hojasDeEstilo($: cheerio.CheerioAPI, paginaUrl: string): string[] {
    const hojas: string[] = [];
    $('link[rel="stylesheet"]').each((_, el) => {
        const hoja = urlAbsoluta($(el).attr('href'), paginaUrl);
        if (hoja) {
            hojas.push(hoja);
        }
    });
    return hojas;
}

// CSS de la propia web: sin Google Fonts ni librerías de iconos, primero los que parecen
// del diseño de la web y como máximo MAX_CSS.
export function cssPropios(hojas: string[]): string[] {
    const propias = hojas.filter((hoja) => !hoja.includes('fonts.googleapis.com') && !CSS_IGNORADO.test(hoja));
    const delDiseno = propias.filter((hoja) => CSS_PRINCIPAL.test(hoja));
    const otras = propias.filter((hoja) => !CSS_PRINCIPAL.test(hoja));
    return [...delDiseno, ...otras].slice(0, MAX_CSS);
}

// Nombres de las fuentes que pide la web a Google Fonts, sin repetir:
// fonts.googleapis.com/css?family=Playfair+Display:700|Lato  →  ["Playfair Display", "Lato"]
export function fuentesDeGoogle(hojas: string[]): string[] {
    const fuentes = new Set<string>();

    for (const hoja of hojas) {
        if (!hoja.includes('fonts.googleapis.com')) {
            continue;
        }
        for (const familias of new URL(hoja).searchParams.getAll('family')) {
            for (const familia of familias.split('|')) {
                const nombre = familia.split(':')[0].replace(/\+/g, ' ');
                fuentes.add(nombre);
            }
        }
    }
    return [...fuentes];
}

// Qué imagen de marca se ha encontrado, para el texto del paso
function describirImagen(logo: string | undefined, icono: string | undefined, svgIncrustado: boolean): string | undefined {
    if (logo) {
        return 'logo';
    }
    if (icono) {
        return svgIncrustado ? 'solo el icono (el logo está dentro de la página)' : 'icono';
    }
    return svgIncrustado ? 'logo dentro de la página (no se puede usar)' : undefined;
}

// Aviso para el usuario cuando la web no se ha podido leer entera o bien
function notaDeLaWeb(truncada: boolean, texto: string, $: cheerio.CheerioAPI): string | undefined {
    if (truncada) {
        return 'La web pesa más de 2 MB y solo se ha leído el principio';
    }
    if (texto.length < 200 && $('script[src]').length > 3) {
        return 'La web se carga con JavaScript y hay poco que leer';
    }
    return undefined;
}

// Descarga la página. Si la dirección con ruta da error (404...), se prueba la portada del sitio.
async function descargarPagina(direccion: string) {
    const pagina = await descargar(direccion);

    const url = new URL(pagina.url);
    const fallaConRuta = pagina.estado >= 400 && pagina.estado < 500 && url.pathname !== '/';
    if (fallaConRuta && (await robotsPermite(url.origin))) {
        return descargar(url.origin);
    }
    return pagina;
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

    const pagina = await descargarPagina(canal.valor);
    if (pagina.estado >= 500) {
        throw new Error(`La web respondió ${pagina.estado}`);
    }
    if (pagina.estado >= 400 || !pagina.tipo.includes('html')) {
        return { estado: 'OMITIDO', detalle: 'No se pudo leer la web' };
    }

    const $ = cheerio.load(pagina.cuerpo.toString('utf-8'));

    const texto = textoDeLaPagina($);
    const contactos = contactosDe($, pagina.url);
    await guardarContactos(restauranteId, contactos);

    const hojas = hojasDeEstilo($, pagina.url);
    const css = cssPropios(hojas);
    const fuentes = fuentesDeGoogle(hojas);
    const estilos = estilosDeLaPagina($);

    const hallado = buscarLogo($);
    const logo = urlAbsoluta(hallado.logo, pagina.url);
    const icono = urlAbsoluta(hallado.icono, pagina.url);
    const imagen = describirImagen(logo, icono, hallado.svgIncrustado);

    // Lo que se ha encontrado, para el texto del paso
    const encontrado: string[] = [];
    if (texto) {
        encontrado.push('texto');
    }
    if (imagen) {
        encontrado.push(imagen);
    }
    if (contactos.instagram || contactos.tiktok) {
        encontrado.push('redes');
    }
    if (contactos.telefono || contactos.whatsapp) {
        encontrado.push('contacto');
    }
    if (css.length > 0 || estilos) {
        encontrado.push('estilos');
    }

    const resumen = encontrado.length > 0 ? encontrado.join(', ') : 'sin contenido útil';
    const nota = notaDeLaWeb(pagina.truncado, texto, $);
    const detalle = nota ? `Web leída: ${resumen}. ${nota}` : `Web leída: ${resumen}`;

    return {
        estado: 'HECHO',
        detalle,
        datos: { url: pagina.url, texto, logo: logo ?? icono ?? null, css, estilos, fuentes },
    };
}
