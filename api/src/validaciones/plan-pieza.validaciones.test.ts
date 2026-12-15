import assert from 'node:assert/strict';
import { test } from 'node:test';
import { esquemaPlanPieza } from './plan-pieza.validaciones.js';

// Un plan correcto para una pieza de 2 fotos
function planValido() {
    return {
        diapositivas: [
            { funcion: 'Portada', texto: 'Boquerones recién hechos', promptImagen: 'Warm close-up of the fried anchovies, natural light' },
            { funcion: 'Ambiente', texto: 'Tu terraza en Málaga', promptImagen: 'The terrace at sunset, keep the real tables and people' },
        ],
        pie: 'Este viernes, boquerones como los de siempre. ¿Te vienes?',
        hashtags: ['#malaga', '#tapas'],
        textoAlt: 'Plato de boquerones fritos sobre una mesa de la terraza',
    };
}

test('acepta un plan con una diapositiva por foto', () => {
    assert.equal(esquemaPlanPieza(2).safeParse(planValido()).success, true);
});

test('rechaza un plan con más o menos diapositivas que fotos', () => {
    assert.equal(esquemaPlanPieza(3).safeParse(planValido()).success, false);
    assert.equal(esquemaPlanPieza(1).safeParse(planValido()).success, false);
});

test('rechaza hashtags sin # o repetidos', () => {
    const sinAlmohadilla = { ...planValido(), hashtags: ['malaga'] };
    const repetidos = { ...planValido(), hashtags: ['#malaga', '#malaga'] };
    assert.equal(esquemaPlanPieza(2).safeParse(sinAlmohadilla).success, false);
    assert.equal(esquemaPlanPieza(2).safeParse(repetidos).success, false);
});

test('rechaza más de 5 hashtags', () => {
    const muchos = { ...planValido(), hashtags: ['#a', '#b', '#c', '#d', '#e', '#f'] };
    assert.equal(esquemaPlanPieza(2).safeParse(muchos).success, false);
});

test('rechaza un texto de diapositiva demasiado largo', () => {
    const plan = planValido();
    plan.diapositivas[0].texto = 'x'.repeat(81);
    assert.equal(esquemaPlanPieza(2).safeParse(plan).success, false);
});
