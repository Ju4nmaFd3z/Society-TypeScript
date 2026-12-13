import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnInit, Output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, ValidatorFn } from '@angular/forms';
import { BotonComponent } from '../../../shared/ui/boton/boton.component';
import { CampoCristalComponent } from '../../../shared/ui/campo-cristal/campo-cristal.component';
import { separarTonos, textoRecortado, tonosValidos } from '../../../shared/validadores/validadores';

// Los campos de la ficha que se pueden cambiar con el lápiz
export type CampoEditable = 'nombre' | 'descripcionCorta' | 'tonos' | 'fraseEjemplo';

// Los tonos son una lista; el resto, un texto
export type ValorCampo = string | string[];

const ETIQUETAS: Record<CampoEditable, string> = {
  nombre: 'Nombre del local',
  descripcionCorta: 'Descripción corta',
  tonos: 'Tonos',
  fraseEjemplo: 'Frase de ejemplo',
};

const VALIDADORES: Record<CampoEditable, ValidatorFn> = {
  nombre: textoRecortado(2, 80),
  descripcionCorta: textoRecortado(0, 120),
  tonos: tonosValidos,
  fraseEjemplo: textoRecortado(0, 160),
};

const MENSAJES: Record<CampoEditable, Record<string, string>> = {
  nombre: {
    vacio: 'Escribe el nombre del local.',
    corto: 'El nombre necesita al menos 2 caracteres.',
    largo: 'El nombre no puede pasar de 80 caracteres.',
  },
  descripcionCorta: { largo: 'La descripción no puede pasar de 120 caracteres.' },
  tonos: {
    sinTonos: 'Escribe al menos un tono.',
    demasiados: 'Elige como mucho 5 tonos.',
    tonoLargo: 'Cada tono puede tener hasta 20 caracteres.',
  },
  fraseEjemplo: { largo: 'La frase no puede pasar de 160 caracteres.' },
};

// M04 · Editar un campo de la ficha
@Component({
  selector: 'app-edicion-campo',
  imports: [ReactiveFormsModule, BotonComponent, CampoCristalComponent],
  templateUrl: './edicion-campo.component.html',
})
export class EdicionCampoComponent implements OnInit, AfterViewInit {
  @Input() campo: CampoEditable = 'nombre';
  @Input() valor: ValorCampo = '';
  @Input() guardando = false;
  @Input() error = '';

  @Output() guardar = new EventEmitter<ValorCampo>();
  @Output() cancelar = new EventEmitter<void>();

  intentado = false;

  formulario = new FormGroup({
    texto: new FormControl(''),
  });

  constructor(private elemento: ElementRef<HTMLElement>) {}

  // En ngOnInit porque el validador depende del @Input campo; los tonos se editan separados por comas
  ngOnInit(): void {
    this.formulario.controls.texto.setValidators(VALIDADORES[this.campo]);
    this.formulario.setValue({ texto: Array.isArray(this.valor) ? this.valor.join(', ') : this.valor });
  }

  // Lleva el foco al campo al abrir, para escribir sin ratón
  ngAfterViewInit(): void {
    this.elemento.nativeElement.querySelector('input')?.focus();
  }

  @HostListener('document:keydown.escape')
  alPulsarEscape(): void {
    if (!this.guardando) {
      this.cancelar.emit();
    }
  }

  get etiqueta(): string {
    return ETIQUETAS[this.campo];
  }

  get ayuda(): string {
    return this.campo === 'tonos' ? 'Sepáralos con comas, hasta 5.' : '';
  }

  get errorTexto(): string {
    const errores = this.formulario.controls.texto.errors;
    if (!this.intentado || !errores) return '';
    return MENSAJES[this.campo][Object.keys(errores)[0]];
  }

  enviar(): void {
    if (this.guardando) {
      return;
    }
    this.intentado = true;
    if (this.formulario.invalid) {
      return;
    }
    const texto = (this.formulario.controls.texto.value ?? '').trim();
    this.guardar.emit(this.campo === 'tonos' ? separarTonos(texto) : texto);
  }
}
