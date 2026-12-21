import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PanelLayoutComponent } from './panel-layout.component';

describe('PanelLayoutComponent', () => {
  let component: PanelLayoutComponent;
  let fixture: ComponentFixture<PanelLayoutComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PanelLayoutComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    })
    .compileComponents();

    fixture = TestBed.createComponent(PanelLayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('da acceso a las seis secciones y al perfil desde la cuenta', () => {
    const panel: HTMLElement = fixture.nativeElement;
    const rutas = Array.from(panel.querySelectorAll('nav a'), (enlace) => enlace.getAttribute('href'));
    expect(rutas).toEqual(['/resumen', '/calendario', '/crear', '/contenido', '/oportunidades', '/ficha']);
    expect(panel.querySelector('a[aria-label="Perfil"]')?.getAttribute('href')).toBe('/perfil');
  });

  it('muestra el panel', () => {
    expect(component).toBeTruthy();
  });
});
