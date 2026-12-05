import { parse, walk, generate } from 'css-tree';
import { prisma } from '../../db/prisma.js';
import { descargar } from '../../utils/web-segura.js';
import { leerLogoConGemini } from './logo-gemini.js';
import type { ResultadoPaso } from './tipos.js';

const MAX_COLORES = 6;

// Si los tres canales de un color (rojo, verde y azul) se diferencian menos que esto,
// es un gris (o blanco o negro)
const DIFERENCIA_MINIMA_DE_COLOR = 20;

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

const SELECTOR_TITULO = /(^|[\s,>])h[1-3]\b/i;
const SELECTOR_TEXTO = /(^|[\s,>])(body|html|p)\b/i;

// Colores en hexadecimal (#abc, #aabbcc) y en rgb() / rgba()
const COLOR_HEXADECIMAL = /#([0-9a-f]{3,8})\b/gi;
const COLOR_RGB = /rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi;

// Un color y una tipografía tal como se guardan en la ficha.
// Son «type» y no «interface» para que Prisma los acepte como JSON.
type ColorHallado = {
    hex: string; // #AABBCC
    origen: 'WEB' | 'IA';
    editado: boolean;
};

type TipografiaHallada = {
    rol: 'TITULOS' | 'TEXTO';
    familia: string;
    origen: 'WEB' | 'IA';
};

// Lo que se saca del CSS de la web
interface LecturaDelCss {
    colores: ColorHallado[];
    titulos?: string; // tipografía de h1, h2 y h3
    texto?: string; // tipografía de body y p
    hayColoresGrises: boolean; // true si había colores, pero todos grises (o de WordPress)
}

// Saca los colores de un valor CSS, todos como #AABBCC
function coloresDe(valor: string): string[] {
    const colores: string[] = [];

    for (const encontrado of valor.matchAll(COLOR_HEXADECIMAL)) {
        const hex = hexCompleto(encontrado[1]);
        if (hex) {
            colores.push(hex);
        }
    }
    for (const encontrado of valor.matchAll(COLOR_RGB)) {
        colores.push(rgbAHex(Number(encontrado[1]), Number(encontrado[2]), Number(encontrado[3])));
    }
    return colores;
}

// "abc" pasa a #AABBCC. Con 6 u 8 dígitos se queda con los 6 primeros (los 2 últimos son la transparencia).
// Con cualquier otra cantidad de dígitos no es un color.
function hexCompleto(digitos: string): string | undefined {
    if (digitos.length === 3 || digitos.length === 4) {
        const [rojo, verde, azul] = digitos;
        return `#${rojo}${rojo}${verde}${verde}${azul}${azul}`.toUpperCase();
    }
    if (digitos.length === 6 || digitos.length === 8) {
        return `#${digitos.slice(0, 6)}`.toUpperCase();
    }
    return undefined;
}

function rgbAHex(rojo: number, verde: number, azul: number): string {
    return `#${aDosDigitos(rojo)}${aDosDigitos(verde)}${aDosDigitos(azul)}`.toUpperCase();
}

// 255 pasa a "ff" y 10 a "0a"
function aDosDigitos(canal: number): string {
    const limitado = Math.min(canal, 255);
    return limitado.toString(16).padStart(2, '0');
}

// Blancos, negros y grises no son el color de la marca: sus tres canales casi no se diferencian
function esGris(hex: string): boolean {
    const rojo = parseInt(hex.slice(1, 3), 16);
    const verde = parseInt(hex.slice(3, 5), 16);
    const azul = parseInt(hex.slice(5, 7), 16);

    const diferencia = Math.max(rojo, verde, azul) - Math.min(rojo, verde, azul);
    return diferencia < DIFERENCIA_MINIMA_DE_COLOR;
}

function esColorDeMarca(hex: string): boolean {
    return !esGris(hex) && !COLORES_WORDPRESS.has(hex);
}

// Primera tipografía del valor de font-family que no sea genérica ni una variable
function familiaDe(valor: string): string | undefined {
    for (const parte of valor.split(',')) {
        const familia = parte.replace(/["']/g, '').replace(/!important/i, '').trim();
        const esUtil = familia !== '' && !familia.startsWith('var(') && !FUENTE_GENERICA.test(familia);
        if (esUtil) {
            return familia;
        }
    }
    return undefined;
}

function sumarPuntos(puntos: Map<string, number>, valor: string, cantidad: number): void {
    for (const hex of coloresDe(valor)) {
        puntos.set(hex, (puntos.get(hex) ?? 0) + cantidad);
    }
}

// Los colores de marca con más puntos, hasta el máximo
function mejoresColores(puntos: Map<string, number>): ColorHallado[] {
    const deMasAMenosPuntos = [...puntos.keys()].sort((a, b) => puntos.get(b)! - puntos.get(a)!);
    const colores: ColorHallado[] = [];

    for (const hex of deMasAMenosPuntos) {
        if (colores.length === MAX_COLORES) {
            break;
        }
        if (esColorDeMarca(hex)) {
            colores.push({ hex, origen: 'WEB', editado: false });
        }
    }
    return colores;
}

// Lee el CSS y devuelve los colores con más puntos y las letras de títulos y texto
export function analizarCss(css: string): LecturaDelCss {
    const puntos = new Map<string, number>();
    let titulos: string | undefined;
    let texto: string | undefined;

    // parseValue: false deja los valores como texto, que es lo que necesitamos
    const ast = parse(css, { parseValue: false, onParseError: () => {} });
    walk(ast, {
        visit: 'Rule',
        enter(regla) {
            const selector = generate(regla.prelude);
            const esDestacado = SELECTOR_DESTACADO.test(selector);

            for (const nodo of regla.block.children) {
                if (nodo.type !== 'Declaration') {
                    continue;
                }
                const propiedad = nodo.property;
                const valor = generate(nodo.value);

                // Las variables --wp-* son los colores de ejemplo de WordPress, no los del local
                if (propiedad.startsWith('--wp-')) {
                    continue;
                }

                if (propiedad.startsWith('--')) {
                    sumarPuntos(puntos, valor, PUNTOS_VARIABLE);
                } else if (PROPIEDADES_COLOR.includes(propiedad)) {
                    sumarPuntos(puntos, valor, esDestacado ? PUNTOS_DESTACADO : PUNTOS_NORMAL);
                } else if (propiedad === 'font-family') {
                    const familia = familiaDe(valor);
                    if (SELECTOR_TITULO.test(selector) && titulos === undefined) {
                        titulos = familia;
                    }
                    if (SELECTOR_TEXTO.test(selector) && texto === undefined) {
                        texto = familia;
                    }
                }
            }
        },
    });

    return { colores: mejoresColores(puntos), titulos, texto, hayColoresGrises: puntos.size > 0 };
}

// Lo que el paso 2 dejó guardado de la web (vacío si no llegó a guardar nada)
async function datosDelPasoWeb(analisisId: string): Promise<DatosWeb> {
    const pasoWeb = await prisma.paso_analisis.findUnique({
        where: { analisis_id_orden: { analisis_id: analisisId, orden: 2 } },
        select: { datos: true },
    });
    return (pasoWeb?.datos ?? {}) as DatosWeb;
}

// Descarga las hojas de estilo y las junta en un solo texto, con los <style> de la propia página.
// Si una hoja no se puede leer, se sigue con las demás.
async function juntarCss(web: DatosWeb): Promise<string> {
    let css = web.estilos ?? '';

    for (const hoja of web.css ?? []) {
        try {
            const descarga = await descargar(hoja);
            if (descarga.estado === 200) {
                css += `\n${descarga.cuerpo.toString('utf-8')}`;
            }
        } catch {
            // esa hoja no se pudo leer
        }
    }
    return css;
}

// Letras de títulos y de texto. Si el CSS no las dice, se usan las de Google Fonts que cargaba la web.
function tipografiasDe(lectura: LecturaDelCss, fuentesDeGoogle: string[]): TipografiaHallada[] {
    const titulos = lectura.titulos ?? fuentesDeGoogle[0];
    const texto = lectura.texto ?? fuentesDeGoogle[1] ?? fuentesDeGoogle[0];

    const tipografias: TipografiaHallada[] = [];
    if (titulos) {
        tipografias.push({ rol: 'TITULOS', familia: titulos, origen: 'WEB' });
    }
    if (texto) {
        tipografias.push({ rol: 'TEXTO', familia: texto, origen: 'WEB' });
    }
    return tipografias;
}

// El texto que ve el usuario en este paso
function describir(colores: ColorHallado[], tipografias: TipografiaHallada[], motivoSinColores: string): string {
    if (colores.length === 0) {
        return `${motivoSinColores}; ${tipografias.length} letras`;
    }
    let deDonde = 'de la web';
    if (colores[0].origen === 'IA') {
        deDonde = 'del logo';
    }
    return `${colores.length} colores ${deDonde} y ${tipografias.length} letras`;
}

// Por qué no hay colores de marca: o la web es en blanco y negro, o no tenía ninguno
function motivoSinColores(lectura: LecturaDelCss): string {
    if (lectura.hayColoresGrises) {
        return 'Web en blanco y negro, sin colores de marca';
    }
    return 'No se encontraron colores en la web';
}

// Paso 4: colores y letras. Primero se leen del CSS de la web (lo que dejó el paso 2):
// cada color suma puntos según dónde aparece y se guardan los 6 con más puntos.
// Si el CSS no da colores de marca, se le pregunta a Gemini mirando el logo.
export async function pasoColores(analisisId: string, restauranteId: string): Promise<ResultadoPaso> {
    const web = await datosDelPasoWeb(analisisId);

    const hayHojas = (web.css ?? []).length > 0;
    if (!hayHojas && !web.estilos && !web.logo) {
        return { estado: 'OMITIDO', detalle: 'La web no tiene estilos ni logo que leer' };
    }

    const lectura = analizarCss(await juntarCss(web));
    let colores = lectura.colores;
    let tipografias = tipografiasDe(lectura, web.fuentes ?? []);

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

    if (colores.length === 0 && tipografias.length === 0) {
        return { estado: 'OMITIDO', detalle: motivoSinColores(lectura) };
    }

    await guardarEnFicha(restauranteId, colores, tipografias);

    return {
        estado: 'HECHO',
        detalle: describir(colores, tipografias, motivoSinColores(lectura)),
        datos: { colores, tipografias },
    };
}

// Guarda en la ficha lo encontrado, salvo lo que el usuario ya haya cambiado
async function guardarEnFicha(restauranteId: string, colores: ColorHallado[], tipografias: TipografiaHallada[]) {
    const ficha = await prisma.ficha_marca.findUnique({ where: { restaurante_id: restauranteId } });
    const origenes = (ficha?.origen_por_campo ?? {}) as Record<string, string>;

    const cambios: { colores?: ColorHallado[]; tipografias?: TipografiaHallada[] } = {};
    if (colores.length > 0 && origenes.colores !== 'USUARIO') {
        cambios.colores = colores;
        origenes.colores = colores[0].origen; // WEB o IA
    }
    if (tipografias.length > 0 && origenes.tipografias !== 'USUARIO') {
        cambios.tipografias = tipografias;
        origenes.tipografias = tipografias[0].origen;
    }

    await prisma.ficha_marca.upsert({
        where: { restaurante_id: restauranteId },
        create: { restaurante_id: restauranteId, ...cambios, origen_por_campo: origenes },
        update: { ...cambios, origen_por_campo: origenes },
    });
}
