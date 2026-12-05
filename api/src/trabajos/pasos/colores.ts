import { parse, walk, generate } from 'css-tree';
import { prisma } from '../../db/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { descargar } from '../../utils/web-segura.js';
import { leerLogoConGemini } from './logo-gemini.js';
import type { ResultadoPaso } from './tipos.js';

const MAX_COLORES = 6;

// Puntos de cada color según dónde aparece
const PUNTOS_VARIABLE = 10; // --primary-color, --brand...
const PUNTOS_DESTACADO = 3; // botones, cabeceras...
const PUNTOS_NORMAL = 1;

// Colores de ejemplo que WordPress y sus paneles ponen en casi todas las webs: no son de la marca
const COLORES_WORDPRESS = new Set([
    '#FF6900', '#FCB900', '#7BDCB5', '#00D084', '#8ED1FC', '#0693E3', '#ABB8C3', '#EB144C', '#F78DA7', '#9B51E0', '#CF2E2E',
    '#46B450', '#DC3232', '#2271B1', '#007CBA', '#006BA1', '#005A87', '#00A0D2',
]);

const SELECTOR_DESTACADO = /button|btn|header|nav|hero|banner|cta/i;
const PROPIEDADES_COLOR = ['color', 'background', 'background-color', 'border-color', 'border'];
const FUENTE_GENERICA = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|inherit|initial|unset|-apple-system|blinkmacsystemfont|segoe ui|roboto|arial|helvetica|helvetica neue|times new roman|georgia|verdana|tahoma)$/i;

interface DatosWeb {
    logo?: string | null; // URL del logo (o del icono) que encontró el paso 2
    css?: string[];
    estilos?: string; // los <style> de la propia página
    fuentes?: string[];
}

// Saca los colores de un valor CSS (#abc, #aabbcc o rgb()) como #AABBCC
function coloresDe(valor: string): string[] {
    const hex = [...valor.matchAll(/#([0-9a-f]{3,8})\b/gi)].flatMap((m) => {
        const h = m[1];
        if (h.length === 3 || h.length === 4) {
            return [`#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toUpperCase()];
        }
        return h.length === 6 || h.length === 8 ? [`#${h.slice(0, 6)}`.toUpperCase()] : [];
    });
    const rgb = [...valor.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi)].map(
        (m) => '#' + [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase(),
    );
    return [...hex, ...rgb];
}

// Blancos, negros y grises no son el color de la marca
function esGris(hex: string): boolean {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return Math.max(r, g, b) - Math.min(r, g, b) < 20;
}

// Primera tipografía del valor de font-family que no sea genérica ni una variable
function familiaDe(valor: string): string | undefined {
    return valor
        .split(',')
        .map((f) => f.replace(/["']/g, '').replace(/!important/i, '').trim())
        .find((f) => f && !f.startsWith('var(') && !FUENTE_GENERICA.test(f));
}

// Lee el CSS y devuelve los colores con más puntos y las letras de títulos y texto
export function analizarCss(css: string) {
    const puntos = new Map<string, number>();
    const sumar = (hex: string, n: number) => puntos.set(hex, (puntos.get(hex) ?? 0) + n);
    let titulos: string | undefined;
    let texto: string | undefined;

    // parseValue: false deja los valores como texto, que es lo que necesitamos
    const ast = parse(css, { parseValue: false, onParseError: () => {} });
    walk(ast, {
        visit: 'Rule',
        enter(regla) {
            const selector = generate(regla.prelude);
            const destacado = SELECTOR_DESTACADO.test(selector);

            regla.block.children.forEach((nodo) => {
                if (nodo.type !== 'Declaration') return;
                const valor = generate(nodo.value);

                // Las variables --wp-* son los colores de ejemplo de WordPress, no los del local
                if (nodo.property.startsWith('--wp-')) {
                    return;
                }
                if (nodo.property.startsWith('--')) {
                    coloresDe(valor).forEach((c) => sumar(c, PUNTOS_VARIABLE));
                } else if (PROPIEDADES_COLOR.includes(nodo.property)) {
                    coloresDe(valor).forEach((c) => sumar(c, destacado ? PUNTOS_DESTACADO : PUNTOS_NORMAL));
                } else if (nodo.property === 'font-family') {
                    const familia = familiaDe(valor);
                    if (/(^|[\s,>])h[1-3]\b/i.test(selector)) titulos ??= familia;
                    if (/(^|[\s,>])(body|html|p)\b/i.test(selector)) texto ??= familia;
                }
            });
        },
    });

    const colores = [...puntos.entries()]
        .filter(([hex]) => !esGris(hex) && !COLORES_WORDPRESS.has(hex))
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_COLORES)
        .map(([hex]) => ({ hex, origen: 'WEB', editado: false }));

    return { colores, titulos, texto, hayColoresGrises: puntos.size > 0 };
}

// Paso 4: colores y letras. Primero se leen del CSS de la web (lo que dejó el paso 2):
// cada color suma puntos según dónde aparece y se guardan los 6 con más puntos.
// Si el CSS no da colores de marca, se le pregunta a Gemini mirando el logo.
export async function pasoColores(analisisId: string, restauranteId: string): Promise<ResultadoPaso> {
    const pasoWeb = await prisma.paso_analisis.findUnique({
        where: { analisis_id_orden: { analisis_id: analisisId, orden: 2 } },
        select: { datos: true },
    });
    const web = (pasoWeb?.datos ?? {}) as DatosWeb;
    const hojas = web.css ?? [];

    if (hojas.length === 0 && !web.estilos && !web.logo) {
        return { estado: 'OMITIDO', detalle: 'La web no tiene estilos ni logo que leer' };
    }

    // Se descargan los CSS y se juntan en uno solo (con los <style> de la página).
    // Si uno falla, se sigue con los demás.
    let css = web.estilos ?? '';
    for (const hoja of hojas) {
        try {
            const r = await descargar(hoja);
            css += r.estado === 200 ? `\n${r.cuerpo.toString('utf-8')}` : '';
        } catch {
            // esa hoja no se pudo leer
        }
    }

    const analisis = analizarCss(css);
    let colores: Prisma.InputJsonObject[] = analisis.colores;

    // Si el CSS no dice la letra, se usan las de Google Fonts que cargaba la web
    const fuentes = web.fuentes ?? [];
    const titulos = analisis.titulos ?? fuentes[0];
    const texto = analisis.texto ?? fuentes[1] ?? fuentes[0];
    let tipografias: Prisma.InputJsonObject[] = [
        titulos && { rol: 'TITULOS', familia: titulos, origen: 'WEB' },
        texto && { rol: 'TEXTO', familia: texto, origen: 'WEB' },
    ].filter(Boolean) as Prisma.InputJsonObject[];

    // Sin colores en el CSS: se mira el logo con Gemini
    if (colores.length === 0 && web.logo) {
        const delLogo = await leerLogoConGemini(web.logo);
        if (delLogo) {
            colores = delLogo.colores.map((hex) => ({ hex, origen: 'IA', editado: false }));
            if (tipografias.length === 0 && delLogo.tipografia) {
                tipografias = [{ rol: 'TITULOS', familia: delLogo.tipografia, origen: 'IA' }];
            }
        }
    }

    // Sin colores de marca: o la web es en blanco y negro, o ni el CSS ni el logo decían ninguno
    const sinColores = analisis.hayColoresGrises ? 'Web en blanco y negro, sin colores de marca' : 'No se encontraron colores en la web';

    if (colores.length === 0 && tipografias.length === 0) {
        return { estado: 'OMITIDO', detalle: sinColores };
    }

    await guardarEnFicha(restauranteId, colores, tipografias);

    const deDonde = colores[0]?.origen === 'IA' ? 'del logo' : 'de la web';
    return {
        estado: 'HECHO',
        detalle: colores.length > 0 ? `${colores.length} colores ${deDonde} y ${tipografias.length} letras` : `${sinColores}; ${tipografias.length} letras`,
        datos: { colores, tipografias },
    };
}

// Guarda en la ficha lo encontrado, salvo lo que el usuario ya haya cambiado
async function guardarEnFicha(restauranteId: string, colores: Prisma.InputJsonObject[], tipografias: Prisma.InputJsonObject[]) {
    const ficha = await prisma.ficha_marca.findUnique({ where: { restaurante_id: restauranteId } });
    const origenes = (ficha?.origen_por_campo ?? {}) as Record<string, string>;

    const cambios: Prisma.ficha_marcaUpdateInput = {};
    if (colores.length > 0 && origenes.colores !== 'USUARIO') {
        cambios.colores = colores;
        origenes.colores = String(colores[0].origen); // WEB o IA
    }
    if (tipografias.length > 0 && origenes.tipografias !== 'USUARIO') {
        cambios.tipografias = tipografias;
        origenes.tipografias = String(tipografias[0].origen);
    }

    await prisma.ficha_marca.upsert({
        where: { restaurante_id: restauranteId },
        create: { restaurante_id: restauranteId, ...cambios, origen_por_campo: origenes } as Prisma.ficha_marcaUncheckedCreateInput,
        update: { ...cambios, origen_por_campo: origenes },
    });
}
