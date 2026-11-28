import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OficinasPage } from './oficinas-page';

const oficinas = [
  { id: 1, nombre: 'Laboratorio', observacion: 'Planta baja' },
  { id: 2, nombre: 'Biblioteca', observacion: '' },
];
const personas = [
  { id: 11, nombre: 'Ana', cargo: 'Encargada', ci: '', oficinaId: 1 },
  { id: 12, nombre: 'Luis', cargo: 'Docente', ci: '120 LP', oficinaId: 2 },
  { id: 15, nombre: 'Pablo', cargo: 'Técnico', ci: null, oficinaId: null },
];

describe('Catálogo de oficinas y responsables', () => {
  let fixture: ComponentFixture<OficinasPage>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [OficinasPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(OficinasPage);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
    fixture.detectChanges();
    cargar(personas);
  });

  function cargar(filas: typeof personas) {
    http.expectOne({ method: 'GET', url: '/api/oficinas' }).flush(oficinas);
    http.expectOne({ method: 'GET', url: '/api/responsables' }).flush(filas);
    fixture.detectChanges();
  }

  function boton(nombre: string) {
    const item = Array.from(el.querySelectorAll('button')).find(btn =>
      (btn.getAttribute('aria-label') || btn.textContent.trim()) === nombre
    );
    expect(item, nombre).toBeDefined();
    item!.click();
    fixture.detectChanges();
  }

  function escribir(nombre: string, texto: string) {
    const input = el.querySelector<HTMLInputElement>('input[aria-label="' + nombre + '"]')!;
    input.value = texto;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function seleccionarOficina(id: string) {
    const select = el.querySelector<HTMLSelectElement>('select#nombre-oficina')!;
    select.value = id;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  afterEach(() => {
    try { http.verify(); } finally { TestBed.resetTestingModule(); }
  });

  it('registra nombre, cargo y CI en la oficina seleccionada y muestra la fila guardada', () => {
    seleccionarOficina('2');
    expect(el.querySelector('tbody')!.textContent).toContain('Luis');
    expect(el.querySelector('tbody')!.textContent).not.toContain('Ana');
    boton('Nuevo responsable');
    escribir('Nombre del responsable', 'Clara');
    escribir('Cargo', 'Bibliotecaria');
    escribir('CI', '100 P');
    boton('Guardar');
    const post = http.expectOne({ method: 'POST', url: '/api/responsables' });
    expect(post.request.body).toEqual({ nombre: 'Clara', cargo: 'Bibliotecaria', ci: '100 P', oficinaId: 2 });
    const creada = { ...post.request.body, id: 22 };
    post.flush(creada);
    cargar([...personas, creada]);
    expect(el.querySelector('tbody .seleccionado')!.textContent).toContain('Clara');
  });

  it('abre una oficina nueva sin responsables y recupera la selección al deshacer', () => {
    boton('Nueva oficina');
    expect(el.querySelector('tbody')!.textContent).toContain('Sin responsables registrados.');
    boton('Deshacer');
    expect(el.querySelector('tbody .seleccionado')!.textContent).toContain('Ana');
    http.expectNone(req => req.method !== 'GET');
  });

  it('deshacer una modificación conserva los datos originales en la grilla', () => {
    boton('Modificar responsable');
    escribir('Nombre del responsable', 'Nombre no guardado');
    boton('Deshacer');
    expect(el.querySelector('tbody')!.textContent).toContain('Ana');
    expect(el.querySelector('tbody')!.textContent).not.toContain('Nombre no guardado');
    http.expectNone(req => req.method !== 'GET');
  });

  it('muestra el rechazo del backend al intentar borrar una oficina con responsables', () => {
    boton('Eliminar oficina');
    http.expectNone(req => req.method === 'DELETE');
    boton('Sí, eliminar');
    http.expectOne({ method: 'DELETE', url: '/api/oficinas/1' }).flush(
      { detail: 'La oficina tiene responsables asociados' }, { status: 409, statusText: 'Conflict' }
    );
    fixture.detectChanges();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('responsables asociados');
    expect(el.querySelector('tbody')!.textContent).toContain('Ana');
  });

  it('permite asignar una oficina a un responsable antiguo sin vínculo', () => {
    seleccionarOficina('');
    expect(el.querySelector('tbody')!.textContent).toContain('Pablo');
    boton('Modificar responsable');
    const destino = el.querySelector<HTMLSelectElement>('select[aria-label="Asignar a oficina"]')!;
    destino.selectedIndex = 2;
    destino.dispatchEvent(new Event('change'));
    boton('Guardar');
    const put = http.expectOne({ method: 'PUT', url: '/api/responsables/15' });
    expect(put.request.body).toMatchObject({ oficinaId: 2, nombre: 'Pablo', cargo: 'Técnico', ci: '' });
    const guardado = { ...personas[2], ...put.request.body };
    put.flush(guardado);
    cargar([personas[0], personas[1], guardado]);
    expect(el.querySelector('tbody .seleccionado')!.textContent).toContain('Pablo');
  });
});
