import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { GruposPage } from './grupos-page';

describe('Grupos contables y auxiliares', () => {
  let fixture: ComponentFixture<GruposPage>;
  let http: HttpTestingController;
  let ventana: HTMLElement;

  const grupo = { codigo: 1, nombre: 'EDIFICACIONES', vidaUtil: 40, observaciones: null, actualizar: true, depreciar: true };
  const segundo = { ...grupo, codigo: 2, nombre: 'MUEBLES Y ENSERES' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [GruposPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(GruposPage);
    http = TestBed.inject(HttpTestingController);
    ventana = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne('/api/grupos').flush([grupo, segundo]);
    http.expectOne('/api/grupos/1/auxiliares').flush([{ codigo: 8, nombre: 'LABORATORIO' }]);
    fixture.detectChanges();
  });

  afterEach(() => {
    try { http.verify(); } finally { TestBed.resetTestingModule(); }
  });

  function boton(texto: string): HTMLButtonElement {
    const encontrado = Array.from(ventana.querySelectorAll('button')).find(b => b.textContent?.trim() === texto);
    if (!encontrado) throw new Error('Botón ausente: ' + texto);
    return encontrado;
  }

  function pulsar(texto: string): void {
    boton(texto).click();
    fixture.detectChanges();
  }

  function escribir(nombre: string): void {
    const input = ventana.querySelector<HTMLInputElement>('input[aria-label="Nombre auxiliar"]')!;
    input.value = nombre;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('carga los auxiliares del grupo elegido y deja que el servidor genere el código del nuevo', () => {
    const select = ventana.querySelector<HTMLSelectElement>('select')!;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    http.expectOne('/api/grupos/2/auxiliares').flush([]);
    fixture.detectChanges();
    expect(ventana.querySelector('tbody')!.textContent).not.toContain('LABORATORIO');

    pulsar('Nuevo');
    escribir('Pantalla retráctil');
    pulsar('Guardar');
    const alta = http.expectOne({ method: 'POST', url: '/api/grupos/2/auxiliares' });
    expect(alta.request.body).toEqual({ nombre: 'Pantalla retráctil' });
    alta.flush({ codigo: 14, nombre: 'Pantalla retráctil' });
    fixture.detectChanges();
    expect(ventana.querySelector('tbody')!.textContent).toContain('14');
    expect(boton('Guardar').disabled).toBe(true);
  });

  it('bloquea el selector mientras llegan los auxiliares y conserva el borrador ante un conflicto', () => {
    const select = ventana.querySelector<HTMLSelectElement>('select')!;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(select.disabled).toBe(true);
    expect(boton('Nuevo').disabled).toBe(true);
    http.expectOne('/api/grupos/2/auxiliares').flush([{ codigo: 3, nombre: 'MESA' }]);
    fixture.detectChanges();
    pulsar('Modificar');
    escribir('ESCRITORIO');
    pulsar('Guardar');
    http.expectOne({ method: 'PUT', url: '/api/grupos/2/auxiliares/3' })
      .flush({ detail: 'Nombre repetido' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(ventana.querySelector<HTMLInputElement>('input.editor')!.value).toBe('ESCRITORIO');
    pulsar('Deshacer');
    expect(ventana.querySelector('tbody')!.textContent).toContain('MESA');
    pulsar('Modificar');
    escribir('MESA GRANDE');
    pulsar('Guardar');
    http.expectOne({ method: 'PUT', url: '/api/grupos/2/auxiliares/3' }).flush({ codigo: 3, nombre: 'MESA GRANDE' });
    fixture.detectChanges();
    expect(ventana.querySelector('tbody')!.textContent).toContain('MESA GRANDE');
    pulsar('Eliminar');
    pulsar('Sí, eliminar');
    http.expectOne({ method: 'DELETE', url: '/api/grupos/2/auxiliares/3' }).flush(null);
    fixture.detectChanges();
    expect(ventana.querySelector('tbody')!.textContent).not.toContain('MESA GRANDE');
  });

  it('deshace cambios sin escribir y conserva el registro al denegarse su eliminación', () => {
    pulsar('Modificar');
    escribir('Nombre descartado');
    pulsar('Deshacer');
    expect(ventana.querySelector('tbody')!.textContent).toContain('LABORATORIO');
    http.expectNone(req => req.method === 'PUT');

    pulsar('Eliminar');
    http.expectNone(req => req.method === 'DELETE');
    pulsar('Sí, eliminar');
    http.expectOne({ method: 'DELETE', url: '/api/grupos/1/auxiliares/8' })
      .flush({ detail: 'El auxiliar tiene activos asignados' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(ventana.querySelector('[role="alert"]')!.textContent).toContain('activos asignados');
    expect(ventana.querySelector('tbody')!.textContent).toContain('LABORATORIO');
  });
});
