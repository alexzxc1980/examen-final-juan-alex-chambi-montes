import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AsignacionPage } from './asignacion-page';

const oficinas = [
  { id: 1, nombre: 'Laboratorio de Sistemas' },
  { id: 2, nombre: 'Sala de computación' },
  { id: 3, nombre: 'Biblioteca' },
];
const responsables = [
  { id: 1, nombre: 'Ana Pérez', cargo: 'Docente', oficinaId: 1 },
  { id: 2, nombre: 'Luis Rojas', cargo: 'Encargado', oficinaId: 2 },
  { id: 3, nombre: 'Eva Soto', cargo: 'Técnica', oficinaId: null },
];
const grupos = [{ codigo: 2, nombre: 'MUEBLES Y ENSERES DE OFICINA', depreciar: true, actualizar: true }];
const primero = {
  codigo: 'PROY-001', descripcion: 'Proyector de aula', oficinaId: 1, responsableId: 1,
  oficina: oficinas[0].nombre, responsable: responsables[0].nombre, cargo: responsables[0].cargo,
  codigoAdicional: 'AULA-1', fechaIncorporacion: '2026-01-10', grupo: grupos[0].nombre,
  auxiliar: 'PROYECTOR', estadoActivo: 'Bueno', estadoRegistro: 'ELABORADO', observaciones: 'Uso académico',
  costoInicial: 3000, depreciacionInicial: 100, vidaUtil: 8, depreciar: true, actualizar: true,
  indiceUfvInicial: 2.5, rube: 'R1', organismoFinanciador: 'UATF', numeroConvenio: 'C1',
  entidad: '0143', unidad: '1', revision: 7,
};
const segundo = { ...primero, codigo: 'PROY-002', descripcion: 'Proyector de laboratorio', revision: 3 };

describe('AsignacionPage: operaciones de activos', () => {
  let fixture: ComponentFixture<AsignacionPage>;
  let page: AsignacionPage;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AsignacionPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(AsignacionPage);
    page = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    cargar([primero, segundo]);
  });

  afterEach(() => {
    try { http.verify(); } finally { TestBed.resetTestingModule(); }
  });

  it('precarga los datos reales y no inventa importes cuando falta la UFV actual', () => {
    expect(page['seleccionado']()?.codigo).toBe('PROY-001');
    expect(page['form'].getRawValue()).toMatchObject({
      codigo: 'PROY-001', descripcion: primero.descripcion, oficinaId: 1, responsableId: 1,
      indiceUfvInicial: 2.5, costoInicial: 3000, depreciacionInicial: 100,
    });
    expect(page['cargo']()).toBe('Docente');
    expect(page['valoracion']()?.valorActual).toBeNull();
    expect(page['importe'](page['valoracion']()?.valorActual)).toBe('—');
    expect(page['modo']()).toBe('ver');
  });

  it('duplica con un código libre y guarda una copia mediante POST sin modificar el original', () => {
    page['nuevo'](true);
    expect(page['form'].controls.codigo.value).toBe('PROY-003');
    expect(page['form'].controls.descripcion.value).toBe(primero.descripcion);
    http.expectNone(r => r.method !== 'GET');

    page['guardar']();
    const request = http.expectOne({ method: 'POST', url: '/api/activos' });
    expect(request.request.body).toMatchObject({
      codigo: 'PROY-003', estadoRegistro: 'ELABORADO', oficinaId: 1, responsableId: 1,
      descripcion: primero.descripcion, costoInicial: 3000, indiceUfvInicial: 2.5,
    });
    expect(request.request.body).not.toHaveProperty('revision');
    expect(request.request.body).not.toHaveProperty('responsable');
    expect(request.request.body).not.toHaveProperty('cargo');
    const copia = { ...primero, codigo: 'PROY-003', revision: 1 };
    request.flush(copia);
    cargar([primero, segundo, copia]);
    expect(page['seleccionado']()?.codigo).toBe('PROY-003');
    expect(page['activos']().find(a => a.codigo === primero.codigo)).toEqual(primero);
  });

  it('cancelar descarta la edición local sin enviar PUT ni cambiar el registro', () => {
    page['modificar']();
    page['form'].patchValue({ descripcion: 'Texto que no debe guardarse', costoInicial: 9500 });
    page['cancelar']();
    cargar([primero, segundo]);
    expect(page['form'].controls.descripcion.value).toBe(primero.descripcion);
    expect(page['form'].controls.costoInicial.value).toBe(primero.costoInicial);
    expect(page['seleccionado']()).toEqual(primero);
    expect(page['modo']()).toBe('ver');
    http.expectNone(r => r.method !== 'GET');
  });

  it('modificar conserva los demás campos y envía la revisión del activo seleccionado', () => {
    page['modificar']();
    page['form'].patchValue({ descripcion: 'Proyector actualizado', observaciones: 'Revisado en laboratorio' });
    page['guardar']();
    const request = http.expectOne({ method: 'PUT', url: '/api/activos/PROY-001' });
    expect(request.request.headers.get('If-Match')).toBe('"7"');
    expect(request.request.body).toMatchObject({
      codigo: 'PROY-001', descripcion: 'Proyector actualizado', observaciones: 'Revisado en laboratorio',
      oficinaId: 1, responsableId: 1, fechaIncorporacion: '2026-01-10', costoInicial: 3000,
      depreciacionInicial: 100, vidaUtil: 8, rube: 'R1', numeroConvenio: 'C1', indiceUfvInicial: 2.5,
    });
    const actualizado = { ...primero, ...request.request.body, revision: 8 };
    request.flush(actualizado);
    cargar([actualizado, segundo]);
    expect(page['seleccionado']()?.descripcion).toBe('Proyector actualizado');
    expect(page['modo']()).toBe('ver');
  });

  it('transferir envía solo la nueva asignación y conserva los datos del activo', () => {
    page['abrirPanel']('transferir');
    expect(page['formTransferencia'].getRawValue()).toEqual({ oficinaId: 1, responsableId: 1 });
    fixture.detectChanges();
    const oficina = lista('[role=dialog] select[formControlName="oficinaId"]');
    const responsable = lista('[role=dialog] select[formControlName="responsableId"]');
    elegir(oficina, 'Biblioteca');
    expect(page['formTransferencia'].controls.responsableId.value).toBe(0);
    expect(opciones(responsable)).toEqual([]);
    expect(responsable.options[0].text).toContain('Sin responsables');
    expect(page['formTransferencia'].invalid).toBe(true);
    elegir(oficina, 'Sala de computación');
    expect(opciones(responsable)).toEqual(['Luis Rojas']);
    elegir(responsable, 'Luis Rojas');
    http.expectNone(r => r.method !== 'GET');
    page['confirmarAccion']();
    const request = http.expectOne({ method: 'PUT', url: '/api/activos/PROY-001/transferencia' });
    expect(request.request.body).toEqual({ oficinaId: 2, responsableId: 2 });
    expect(request.request.headers.get('If-Match')).toBe('"7"');
    const transferido = { ...primero, oficinaId: 2, responsableId: 2, oficina: oficinas[1].nombre,
      responsable: responsables[1].nombre, cargo: responsables[1].cargo, revision: 8 };
    request.flush(transferido);
    cargar([transferido, segundo]);
    expect(page['seleccionado']()).toMatchObject({
      oficina: 'Sala de computación', responsable: 'Luis Rojas', descripcion: primero.descripcion,
      costoInicial: primero.costoInicial, fechaIncorporacion: primero.fechaIncorporacion,
    });
    expect(page['panel']()).toBeNull();
  });

  it('al crear sólo se pueden elegir responsables de la oficina seleccionada', () => {
    page['nuevo']();
    fixture.detectChanges();
    const oficina = lista('#oficina-activo');
    const responsable = lista('#responsable-activo');
    expect(opciones(responsable)).toEqual([]);

    elegir(oficina, 'Laboratorio de Sistemas');
    expect(opciones(responsable)).toEqual(['Ana Pérez']);
    elegir(responsable, 'Ana Pérez');
    expect(page['form'].controls.responsableId.value).toBe(1);

    elegir(oficina, 'Biblioteca');
    expect(opciones(responsable)).toEqual([]);
    expect(responsable.options[0].text).toContain('Sin responsables');
    expect(page['form'].controls.responsableId.value).toBe(0);
    expect(page['form'].controls.responsableId.invalid).toBe(true);

    elegir(oficina, 'Sala de computación');
    expect(opciones(responsable)).toEqual(['Luis Rojas']);
    elegir(responsable, 'Luis Rojas');
    expect(page['form'].getRawValue()).toMatchObject({ oficinaId: 2, responsableId: 2 });
    http.expectNone(r => r.method !== 'GET');
  });

  it.each(['Modificar', 'Duplicar', 'Transferir'])(
    '%s exige corregir un responsable histórico sin oficina antes de guardar',
    accion => {
      const antiguo = { ...primero, responsableId: 3, responsable: 'Eva Soto', cargo: 'Técnica' };
      page['actualizar']();
      cargar([antiguo, segundo]);
      const lectura: HTMLInputElement = fixture.nativeElement.querySelector('#responsable-activo');
      expect(lectura.readOnly).toBe(true);
      expect(lectura.value).toBe('Eva Soto');

      const botones: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('.barra-acciones button'));
      const boton = botones.find(b => b.textContent.trim() === accion);
      expect(boton).toBeDefined();
      boton!.click();
      fixture.detectChanges();

      const transferencia = accion === 'Transferir';
      const formulario = transferencia ? page['formTransferencia'] : page['form'];
      const responsable = lista(transferencia ? '[role=dialog] select[formControlName="responsableId"]' : '#responsable-activo');
      expect(opciones(responsable)).toEqual(['Ana Pérez']);
      expect(formulario.controls.oficinaId.value).toBe(1);
      expect(formulario.controls.responsableId.value).toBe(0);
      expect(formulario.invalid).toBe(true);
      if (transferencia) page['confirmarAccion']();
      else page['guardar']();
      http.expectNone(r => r.method !== 'GET');

      elegir(responsable, 'Ana Pérez');
      expect(formulario.controls.responsableId.value).toBe(1);
      expect(formulario.valid).toBe(true);
    },
  );

  it('Buscar filtra los responsables por oficina y recupera el catálogo completo al elegir Todas', () => {
    page['abrirPanel']('buscar');
    fixture.detectChanges();
    const oficina = lista('.busqueda select[formControlName="oficinaId"]');
    const responsable = lista('.busqueda select[formControlName="responsableId"]');
    expect(opciones(responsable)).toEqual(['Ana Pérez', 'Luis Rojas', 'Eva Soto']);

    elegir(oficina, 'Sala de computación');
    expect(opciones(responsable)).toEqual(['Luis Rojas']);
    elegir(responsable, 'Luis Rojas');
    elegir(oficina, 'Biblioteca');
    expect(page['filtros'].controls.responsableId.value).toBe(0);
    expect(opciones(responsable)).toEqual([]);
    elegir(oficina, 'Todas');
    expect(opciones(responsable)).toEqual(['Ana Pérez', 'Luis Rojas', 'Eva Soto']);
    http.expectNone(r => r.method !== 'GET');
  });

  it('aprobar requiere confirmación y bloquea la edición del registro aprobado', () => {
    page['abrirPanel']('aprobar');
    http.expectNone(r => r.method !== 'GET');
    page['confirmarAccion']();
    const request = http.expectOne({ method: 'PUT', url: '/api/activos/PROY-001/aprobacion' });
    expect(request.request.body).toBeNull();
    expect(request.request.headers.get('If-Match')).toBe('"7"');
    const aprobado = { ...primero, estadoRegistro: 'APROBADO', revision: 8 };
    request.flush(aprobado);
    cargar([aprobado, segundo]);
    page['modificar']();
    page['guardar']();
    expect(page['modo']()).toBe('ver');
    expect(page['seleccionado']()?.estadoRegistro).toBe('APROBADO');
    http.expectNone(r => r.method !== 'GET');
  });

  it('filtra la búsqueda, abre el resultado elegido y navega sin escribir datos', () => {
    page['abrirPanel']('buscar');
    page['filtros'].patchValue({ codigo: 'proy-002', oficinaId: 1, responsableId: 1 });
    expect(page['resultados']().map(a => a.codigo)).toEqual(['PROY-002']);
    page['elegido'].set('PROY-002');
    page['aceptarBusqueda']();
    valorar();
    expect(page['seleccionado']()?.codigo).toBe('PROY-002');
    expect(page['form'].controls.descripcion.value).toBe(segundo.descripcion);
    expect(page['panel']()).toBeNull();
    page['navegar'](0);
    valorar();
    expect(page['seleccionado']()?.codigo).toBe('PROY-001');
    page['navegar'](-1);
    expect(page['seleccionado']()?.codigo).toBe('PROY-001');
    http.expectNone(r => r.method !== 'GET');
  });

  it('eliminar no envía la petición hasta confirmar y selecciona el siguiente registro', () => {
    page['abrirPanel']('eliminar');
    http.expectNone(r => r.method !== 'GET');
    page['confirmarAccion']();
    const request = http.expectOne({ method: 'DELETE', url: '/api/activos/PROY-001' });
    expect(request.request.headers.get('If-Match')).toBe('"7"');
    request.flush(null);
    cargar([segundo]);
    expect(page['activos']()).toEqual([segundo]);
    expect(page['seleccionado']()?.codigo).toBe('PROY-002');
  });

  it('un conflicto de revisión conserva la edición y muestra el error para no sobrescribir datos', () => {
    page['modificar']();
    page['form'].controls.descripcion.setValue('Edición pendiente');
    page['guardar']();
    http.expectOne({ method: 'PUT', url: '/api/activos/PROY-001' })
      .flush({ detail: 'El activo cambió' }, { status: 412, statusText: 'Precondition Failed' });
    expect(page['error']()).toContain('El activo cambió');
    expect(page['form'].controls.descripcion.value).toBe('Edición pendiente');
    expect(page['seleccionado']()?.descripcion).toBe(primero.descripcion);
    expect(page['ocupado']()).toBe(false);
  });

  it('tras un error 412, cancelar recarga la versión vigente para volver a editar con su revisión', () => {
    page['modificar']();
    page['form'].controls.descripcion.setValue('Edición sobre una versión antigua');
    page['guardar']();
    http.expectOne({ method: 'PUT', url: '/api/activos/PROY-001' })
      .flush({ detail: 'El activo cambió' }, { status: 412, statusText: 'Precondition Failed' });

    page['cancelar']();
    const vigente = { ...primero, descripcion: 'Cambio guardado por otra sesión', costoInicial: 4000, revision: 9 };
    cargar([vigente, segundo]);
    expect(page['form'].controls.descripcion.value).toBe(vigente.descripcion);
    expect(page['form'].controls.costoInicial.value).toBe(4000);
    expect(page['seleccionado']()?.revision).toBe(9);
    expect(page['error']()).toBe('');

    page['modificar']();
    page['form'].controls.observaciones.setValue('Edición después de recargar');
    page['guardar']();
    const request = http.expectOne({ method: 'PUT', url: '/api/activos/PROY-001' });
    expect(request.request.headers.get('If-Match')).toBe('"9"');
    expect(request.request.body).toMatchObject({
      descripcion: vigente.descripcion, costoInicial: 4000, observaciones: 'Edición después de recargar',
    });
    const guardado = { ...vigente, ...request.request.body, revision: 10 };
    request.flush(guardado);
    cargar([guardado, segundo]);
    expect(page['modo']()).toBe('ver');
    expect(page['seleccionado']()?.revision).toBe(10);
  });

  function lista(selector: string): HTMLSelectElement {
    const select = fixture.nativeElement.querySelector(selector) as HTMLSelectElement | null;
    expect(select, selector).not.toBeNull();
    return select!;
  }

  function opciones(select: HTMLSelectElement): string[] {
    return Array.from(select.options).slice(1).map(opcion => opcion.text);
  }

  function elegir(select: HTMLSelectElement, nombre: string): void {
    const opcion = Array.from(select.options).find(item => item.text === nombre);
    expect(opcion, nombre).toBeDefined();
    select.value = opcion!.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  function valorar(): void {
    http.match(r => r.method === 'GET' && r.url.endsWith('/valoracion')).forEach(r => r.flush({
      fechaCalculo: '2026-11-28', ufvInicial: 2.5, ufvActual: null, factorActual: null,
      valorActual: null, porcentajeDepreciacion: 12.5, depreciacionGestion: null,
      depreciacionAcumulada: null, valorNeto: null, diasUso: 322, vidaUtilAgotada: false,
      advertencia: 'Indica la UFV actual para calcular la actualización.',
    }));
  }

  function cargar(activos: typeof primero[]): void {
    http.expectOne('/api/activos').flush(activos);
    http.expectOne('/api/oficinas').flush(oficinas);
    http.expectOne('/api/responsables').flush(responsables);
    http.expectOne('/api/grupos').flush(grupos);
    http.expectOne('/api/auxiliares').flush([{ codigo: 1, grupoCodigo: 2, nombre: 'PROYECTOR' }]);
    valorar();
    fixture.detectChanges();
  }
});
