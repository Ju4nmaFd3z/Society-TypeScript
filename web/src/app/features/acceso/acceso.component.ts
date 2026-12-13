import { Component } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { SesionService } from '../../core/sesion/sesion.service';
import { BotonComponent } from '../../shared/ui/boton/boton.component';
import { CampoCristalComponent } from '../../shared/ui/campo-cristal/campo-cristal.component';
import { CasillaComponent } from '../../shared/ui/casilla/casilla.component';
import { ChipComponent } from '../../shared/ui/chip/chip.component';
import { TarjetaCristalComponent } from '../../shared/ui/tarjeta-cristal/tarjeta-cristal.component';
import { ErrorSociety } from '../../core/api/error-society';
import { casillaMarcada } from '../../shared/validadores/validadores';

// S01A · Acceso: crear cuenta o iniciar sesión (con la API real)
@Component({
  selector: 'app-acceso',
  imports: [
    ReactiveFormsModule,
    BotonComponent,
    CampoCristalComponent,
    CasillaComponent,
    ChipComponent,
    TarjetaCristalComponent,
  ],
  templateUrl: './acceso.component.html',
})
export class AccesoComponent {
  modo: 'crear' | 'entrar' = 'crear';
  verContrasena = false;
  intentado = false;
  mensajeError = '';

  formulario = new FormGroup(
    {
      correo: new FormControl('', [Validators.required, Validators.email, Validators.maxLength(254)]),
      contrasena: new FormControl('', [Validators.required, Validators.minLength(8)]),
      terminos: new FormControl(false),
    },
    // Los términos solo son obligatorios al crear la cuenta
    { validators: casillaMarcada('terminos', () => this.modo === 'crear') },
  );

  constructor(
    private sesion: SesionService,
    private router: Router,
  ) {}

  cambiarModo(modo: 'crear' | 'entrar'): void {
    this.modo = modo;
    this.intentado = false;
    this.mensajeError = '';
    // El modo no es un campo, así que el grupo no se revalida solo al cambiarlo
    this.formulario.updateValueAndValidity();
  }

  // Los errores solo se enseñan si el campo se ha tocado o se ha pulsado «Continuar»
  get errorCorreo(): string {
    const correo = this.formulario.controls.correo;
    if (!correo.touched && !this.intentado) return '';
    if (correo.hasError('required')) return 'Escribe tu correo electrónico.';
    if (correo.hasError('maxlength')) return 'El correo no puede pasar de 254 caracteres.';
    if (correo.hasError('email')) return 'Escribe un correo válido, por ejemplo nombre@correo.es.';
    return '';
  }

  get errorContrasena(): string {
    const contrasena = this.formulario.controls.contrasena;
    if (!contrasena.touched && !this.intentado) return '';
    if (contrasena.hasError('required')) return 'Escribe tu contraseña.';
    if (contrasena.hasError('minlength')) return 'La contraseña necesita al menos 8 caracteres.';
    return '';
  }

  get errorTerminos(): string {
    return this.intentado && this.formulario.hasError('casillaSinMarcar')
      ? 'Para crear la cuenta tienes que aceptar los términos y la política de privacidad.'
      : '';
  }

  async enviar(): Promise<void> {
    this.intentado = true;
    this.mensajeError = '';

    if (this.formulario.invalid) {
      return;
    }

    // Control de correo y contrasena. Si el correo ya tiene cuenta, se cambia a modo «entrar» y se enseña un mensaje de error.
    const correo = this.formulario.controls.correo.value ?? '';
    const contrasena = this.formulario.controls.contrasena.value ?? '';

    try {
    if (this.modo === 'crear') {
      await this.sesion.registrar(correo, contrasena);
    } else {
      await this.sesion.iniciarSesion(correo, contrasena);
    }
    this.router.navigateByUrl(this.sesion.rutaDeInicio());
  } catch (e) {
    const codigo = e instanceof ErrorSociety ? e.code : undefined;
    if (codigo === 'DUPLICADO') {
      this.cambiarModo('entrar');
      this.mensajeError = 'Ese correo ya tiene una cuenta. Inicia sesión.';
    } else if (codigo === 'CREDENCIALES_INCORRECTAS') {
      this.mensajeError = 'El correo o la contraseña no son correctos.';
    } else {
      this.mensajeError = 'No se pudo conectar. Inténtalo de nuevo.';
    }
  }
  }
}
