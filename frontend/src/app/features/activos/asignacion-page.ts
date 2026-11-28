import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin } from 'rxjs';

interface Oficina { id: number; nombre: string; }
interface Responsable extends Oficina { cargo: string; }
type Catalogo = 'oficinas' | 'responsables';
type Panel = Catalogo | 'buscar' | 'grupos' | 'transferir' | 'aprobar' | 'eliminar' | 'salir' | null;
interface Grupo { codigo: number; nombre: string; depreciar: boolean; actualizar: boolean; }
interface Asignacion {
  codigo: string; descripcion: string; oficinaId: number; responsableId: number;
  oficina: string; responsable: string; cargo: string; revision: number;
  codigoAdicional: string; fechaIncorporacion: string; grupo: string; auxiliar: string;
  estadoActivo: string; estadoRegistro: string; observaciones: string; costoInicial: number;
  depreciacionInicial: number; vidaUtil: number; depreciar: boolean; actualizar: boolean;
  rube: string; organismoFinanciador: string; numeroConvenio: string; entidad: string; unidad: string;
  indiceUfvInicial: number | null;
}
interface Valoracion {
  fechaCalculo: string; ufvInicial: number | null; ufvActual: number | null;
  factorActual: number | null; valorActual: number | null; porcentajeDepreciacion: number | null;
  depreciacionGestion: number | null; depreciacionAcumulada: number | null; valorNeto: number | null;
  diasUso: number; vidaUtilAgotada: boolean; advertencia: string | null;
}

@Component({
  imports: [ReactiveFormsModule], selector: 'app-asignacion-page',
  styleUrl: './asignacion-page.scss', templateUrl: './asignacion-page.html',
})
export class AsignacionPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private consultaValoracion = 0;
  protected readonly activos = signal<Asignacion[]>([]);
  protected readonly seleccionado = signal<Asignacion | null>(null);
  protected readonly oficinas = signal<Oficina[]>([]);
  protected readonly responsables = signal<Responsable[]>([]);
  protected readonly grupos = signal<Grupo[]>([]);
  protected readonly modo = signal<'ver' | 'nuevo' | 'editar'>('ver');
  protected readonly ocupado = signal(false);
  protected readonly calculando = signal(false);
  protected readonly error = signal('');
  protected readonly mensaje = signal('');
  protected readonly panel = signal<Panel>(null);
  protected readonly valoracion = signal<Valoracion | null>(null);
  protected readonly errorValoracion = signal('');
  protected readonly elegido = signal('');
  protected readonly registroCatalogo = signal<Oficina | Responsable | null>(null);
  protected readonly accionCatalogo = signal<'nuevo' | 'editar' | 'eliminar' | null>(null);
  protected readonly errorCatalogo = signal('');
  protected readonly fechaCalculo = new FormControl(this.fechaHoy(), { nonNullable: true });
  protected readonly ufvActual = new FormControl<number | null>(null, [Validators.min(0.00001)]);
  protected readonly filtros = this.fb.group({ codigo: [''], oficinaId: [0], responsableId: [0], grupo: [''], auxiliar: [''], costo: new FormControl<number | null>(null), estado: [''] });
  protected readonly formTransferencia = this.fb.group({ oficinaId: [0, Validators.min(1)], responsableId: [0, Validators.min(1)] });
  protected readonly formCatalogo = this.fb.group({ nombre: [''], cargo: [''] });
  protected readonly form = this.fb.group({
    codigo: ['', [Validators.required, Validators.pattern('[A-Z0-9][A-Z0-9._-]{0,14}')]],
    descripcion: ['', [Validators.required, Validators.maxLength(150)]],
    oficinaId: [0, [Validators.required, Validators.min(1)]],
    responsableId: [0, [Validators.required, Validators.min(1)]],
    fechaIncorporacion: ['', Validators.required],
    indiceUfvInicial: new FormControl<number | null>(null, [Validators.min(0.00001)]),
    costoInicial: [0, [Validators.required, Validators.min(0)]],
    grupo: ['', Validators.required], auxiliar: ['PROYECTOR', [Validators.required, Validators.maxLength(50)]],
    estadoActivo: ['Bueno', Validators.required], estadoRegistro: ['ELABORADO'],
    codigoAdicional: ['', Validators.maxLength(15)], observaciones: ['', Validators.maxLength(4000)],
    depreciacionInicial: [0, [Validators.required, Validators.min(0)]],
    vidaUtil: [8, [Validators.required, Validators.min(0.01), Validators.max(9999.99)]],
    depreciar: [true], actualizar: [true], rube: ['', Validators.maxLength(15)],
    organismoFinanciador: ['', Validators.maxLength(10)], numeroConvenio: ['', Validators.maxLength(10)],
    entidad: ['0143'], unidad: ['1']
  });

  ngOnInit(): void {
    this.actualizar();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const panel = params.get('panel');
      if (panel === 'buscar' || panel === 'grupos' || panel === 'oficinas' || panel === 'responsables') this.abrirPanel(panel);
    });
  }

  protected actualizar(): void {
    this.ocupado.set(true);
    forkJoin({ activos: this.http.get<Asignacion[]>('/api/activos'), oficinas: this.http.get<Oficina[]>('/api/oficinas'),
      responsables: this.http.get<Responsable[]>('/api/responsables'), grupos: this.http.get<Grupo[]>('/api/grupos')
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: datos => {
        this.activos.set(datos.activos); this.oficinas.set(datos.oficinas);
        this.responsables.set(datos.responsables); this.grupos.set(datos.grupos);
        if (this.modo() === 'ver') {
          const actual = datos.activos.find(a => a.codigo === this.seleccionado()?.codigo) ?? datos.activos[0] ?? null;
          this.seleccionado.set(actual);
          if (actual) this.cargarFicha(actual); else { this.form.reset(); this.valoracion.set(null); }
        }
        this.ocupado.set(false); this.error.set('');
        const pendiente = this.route.snapshot.queryParamMap.get('panel');
        if (!this.panel() && (pendiente === 'buscar' || pendiente === 'grupos' || pendiente === 'oficinas' || pendiente === 'responsables')) this.abrirPanel(pendiente);
      }, error: fallo => this.fallo(fallo)
    });
  }

  private cargarFicha(activo: Asignacion): void {
    this.form.reset({ ...activo, codigoAdicional: activo.codigoAdicional ?? '', observaciones: activo.observaciones ?? '',
      rube: activo.rube ?? '', organismoFinanciador: activo.organismoFinanciador ?? '', numeroConvenio: activo.numeroConvenio ?? '',
      indiceUfvInicial: activo.indiceUfvInicial ?? null });
    this.calcular();
  }

  protected ver(activo: Asignacion): void {
    this.seleccionado.set(activo); this.modo.set('ver'); this.cargarFicha(activo); this.error.set(''); this.mensaje.set('');
  }
  protected indice(): number { return this.activos().findIndex(a => a.codigo === this.seleccionado()?.codigo); }
  protected navegar(posicion: number): void {
    const activo = this.activos()[posicion];
    if (activo && this.modo() === 'ver' && !this.ocupado()) this.ver(activo);
  }

  protected nuevo(duplicar = false): void {
    if (this.ocupado() || this.modo() !== 'ver') return;
    const original = duplicar ? this.seleccionado() : null;
    if (duplicar && !original) return;
    const usados = new Set(this.activos().map(a => a.codigo));
    let numero = 1;
    while (usados.has(`PROY-${String(numero).padStart(3, '0')}`)) numero++;
    const grupo = this.grupos().find(g => g.nombre === 'MUEBLES Y ENSERES DE OFICINA') ?? this.grupos()[0];
    this.form.reset({ codigo: '', descripcion: '', oficinaId: 0, responsableId: 0, fechaIncorporacion: this.fechaHoy(),
      indiceUfvInicial: null, costoInicial: 0, grupo: grupo?.nombre ?? '', auxiliar: 'PROYECTOR', estadoActivo: 'Bueno',
      estadoRegistro: 'ELABORADO', codigoAdicional: '', observaciones: '', depreciacionInicial: 0, vidaUtil: 8,
      depreciar: grupo?.depreciar ?? false, actualizar: grupo?.actualizar ?? false,
      rube: '', organismoFinanciador: '', numeroConvenio: '', entidad: '0143', unidad: '1' });
    if (original) this.form.patchValue({ ...original, indiceUfvInicial: original.indiceUfvInicial ?? null });
    this.form.patchValue({ codigo: `PROY-${String(numero).padStart(3, '0')}`, estadoRegistro: 'ELABORADO' });
    this.modo.set('nuevo'); this.error.set(''); this.mensaje.set(duplicar ? 'Copia preparada. Revisa el código y pulsa Guardar.' : '');
    this.valoracion.set(null); this.errorValoracion.set(''); this.consultaValoracion++; this.calculando.set(false);
  }

  protected modificar(): void {
    if (this.seleccionado()?.estadoRegistro !== 'ELABORADO' || this.ocupado()) return;
    this.modo.set('editar'); this.error.set(''); this.mensaje.set('');
  }
  protected cambiarGrupo(): void {
    const grupo = this.grupos().find(g => g.nombre === this.form.controls.grupo.value);
    if (grupo) this.form.patchValue({ depreciar: grupo.depreciar, actualizar: grupo.actualizar });
  }
  protected cargo(): string { return this.responsables().find(r => r.id === this.form.controls.responsableId.value)?.cargo ?? ''; }
  protected auxiliares(): string[] { return [...new Set(this.activos().map(a => a.auxiliar).filter(Boolean))].sort(); }
  protected importe(valor: number | null | undefined, decimales = 2): string {
    return valor == null ? '—' : valor.toLocaleString('es-BO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
  }

  protected guardar(): void {
    if (this.ocupado() || this.modo() === 'ver') return;
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Completa los campos obligatorios y revisa los valores marcados.'); return; }
    const datos = this.form.getRawValue(); datos.descripcion = datos.descripcion.trim(); datos.auxiliar = datos.auxiliar.trim();
    if (!datos.descripcion || !datos.auxiliar || datos.depreciacionInicial > datos.costoInicial) {
      this.error.set('Revisa la descripción, el auxiliar y que la depreciación inicial no supere el costo.'); return;
    }
    this.ocupado.set(true); this.error.set('');
    const peticion = this.modo() === 'nuevo' ? this.http.post<Asignacion>('/api/activos', datos)
      : this.http.put<Asignacion>(`/api/activos/${encodeURIComponent(datos.codigo)}`, datos, { headers: this.revision() });
    peticion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: dato => { this.ver(dato); this.mensaje.set('Activo guardado.'); this.actualizar(); }, error: fallo => this.fallo(fallo)
    });
  }
  protected cancelar(): void {
    if (this.ocupado()) return;
    this.modo.set('ver'); this.error.set(''); this.mensaje.set('');
    this.actualizar();
  }

  protected abrirPanel(panel: Exclude<Panel, null>): void {
    if (this.ocupado()) return;
    if (!this.descartarCatalogo()) return;
    if (this.modo() !== 'ver' && (panel === 'buscar' || panel === 'transferir' || panel === 'aprobar' || panel === 'eliminar')) {
      this.error.set('Guarda o cancela la edición del activo antes de continuar.'); return;
    }
    this.panel.set(panel); this.accionCatalogo.set(null); this.errorCatalogo.set(''); this.error.set('');
    if (panel === 'buscar') this.elegido.set(this.seleccionado()?.codigo ?? '');
    if (panel === 'transferir') this.formTransferencia.reset({ oficinaId: this.seleccionado()?.oficinaId ?? 0,
      responsableId: this.seleccionado()?.responsableId ?? 0 });
  }
  protected cerrarPanel(): void {
    if (this.ocupado()) return;
    if (!this.descartarCatalogo()) return;
    this.panel.set(null); this.accionCatalogo.set(null); this.errorCatalogo.set('');
    if (this.route.snapshot.queryParamMap.has('panel')) void this.router.navigate([], { relativeTo: this.route,
      queryParams: { panel: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  protected resultados(): Asignacion[] {
    const f = this.filtros.getRawValue();
    return this.activos().filter(a => (!f.codigo || a.codigo.toLowerCase().includes(f.codigo.trim().toLowerCase()))
      && (!f.oficinaId || a.oficinaId === Number(f.oficinaId)) && (!f.responsableId || a.responsableId === Number(f.responsableId))
      && (!f.grupo || a.grupo === f.grupo) && (!f.auxiliar || a.auxiliar === f.auxiliar)
      && (f.costo == null || Number(a.costoInicial) === f.costo) && (!f.estado || a.estadoRegistro === f.estado));
  }
  protected aceptarBusqueda(): void {
    const activo = this.resultados().find(a => a.codigo === this.elegido());
    if (activo) { this.ver(activo); this.cerrarPanel(); }
  }

  protected confirmarAccion(): void {
    if (!['eliminar', 'transferir', 'aprobar'].includes(this.panel() ?? '')) return;
    const activo = this.seleccionado(); if (!activo || this.ocupado()) return;
    const base = `/api/activos/${encodeURIComponent(activo.codigo)}`; const opciones = { headers: this.revision() };
    if (this.panel() === 'eliminar') {
      this.ocupado.set(true);
      this.http.delete(base, opciones).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.ocupado.set(false); this.cerrarPanel(); this.seleccionado.set(null); this.mensaje.set('Activo eliminado.'); this.actualizar(); },
        error: fallo => this.fallo(fallo)
      }); return;
    }
    if (this.panel() === 'transferir' && this.formTransferencia.invalid) { this.error.set('Selecciona la oficina y el responsable de destino.'); return; }
    const transferir = this.panel() === 'transferir'; this.ocupado.set(true);
    this.http.put<Asignacion>(base + (transferir ? '/transferencia' : '/aprobacion'),
      transferir ? this.formTransferencia.getRawValue() : null, opciones).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: dato => { this.ocupado.set(false); this.cerrarPanel(); this.ver(dato);
          this.mensaje.set(transferir ? 'Asignación actualizada.' : 'Activo aprobado.'); this.actualizar(); },
        error: fallo => this.fallo(fallo)
      });
  }

  protected calcular(hoy = false): void {
    if (hoy) this.fechaCalculo.setValue(this.fechaHoy());
    const activo = this.seleccionado(); if (!activo || this.modo() !== 'ver') return;
    const consulta = ++this.consultaValoracion; this.valoracion.set(null); this.errorValoracion.set('');
    if (!this.fechaCalculo.value || this.ufvActual.invalid) { this.calculando.set(false); this.errorValoracion.set('Revisa la fecha de cálculo y el índice UFV.'); return; }
    let params = new HttpParams().set('fecha', this.fechaCalculo.value);
    if (this.ufvActual.value != null) params = params.set('ufvActual', this.ufvActual.value);
    this.calculando.set(true);
    this.http.get<Valoracion>(`/api/activos/${encodeURIComponent(activo.codigo)}/valoracion`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: dato => { if (consulta === this.consultaValoracion) { this.valoracion.set(dato); this.calculando.set(false); } },
        error: (fallo: HttpErrorResponse) => { if (consulta === this.consultaValoracion) {
          this.calculando.set(false); this.errorValoracion.set(fallo.error?.detail || fallo.error?.message || 'No se pudo calcular la valoración.');
        } }
      });
  }

  protected registrosCatalogo(): (Oficina | Responsable)[] { return this.panel() === 'oficinas' ? this.oficinas() : this.responsables(); }
  protected cargoRegistro(registro: Oficina | Responsable): string { return 'cargo' in registro ? registro.cargo : ''; }
  protected editarCatalogo(accion: 'nuevo' | 'editar' | 'eliminar', registro: Oficina | Responsable | null = null): void {
    if (!this.descartarCatalogo()) return;
    const oficina = this.panel() === 'oficinas';
    this.accionCatalogo.set(accion); this.registroCatalogo.set(registro); this.errorCatalogo.set('');
    this.formCatalogo.controls.nombre.setValidators([Validators.required, Validators.maxLength(oficina ? 65 : 35)]);
    this.formCatalogo.controls.cargo.setValidators(oficina ? [] : [Validators.required, Validators.maxLength(35)]);
    this.formCatalogo.reset({ nombre: registro?.nombre ?? '', cargo: registro ? this.cargoRegistro(registro) : '' });
  }
  protected guardarCatalogo(): void {
    const tipo = this.panel(); if ((tipo !== 'oficinas' && tipo !== 'responsables') || this.ocupado()) return;
    const registro = this.registroCatalogo(); const datos = this.formCatalogo.getRawValue(); datos.nombre = datos.nombre.trim(); datos.cargo = datos.cargo.trim();
    if (this.accionCatalogo() !== 'eliminar' && (this.formCatalogo.invalid || !datos.nombre || (tipo === 'responsables' && !datos.cargo))) {
      this.errorCatalogo.set('Completa el nombre y, para responsables, el cargo.'); this.formCatalogo.markAllAsTouched(); return;
    }
    this.ocupado.set(true); this.errorCatalogo.set('');
    const cuerpo = tipo === 'oficinas' ? { nombre: datos.nombre } : datos; const eliminando = this.accionCatalogo() === 'eliminar';
    const peticion = eliminando ? this.http.delete<Oficina | Responsable>(`/api/${tipo}/${registro!.id}`)
      : this.accionCatalogo() === 'nuevo' ? this.http.post<Oficina | Responsable>(`/api/${tipo}`, cuerpo)
      : this.http.put<Oficina | Responsable>(`/api/${tipo}/${registro!.id}`, { ...cuerpo, id: registro!.id });
    peticion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: dato => {
        if (this.modo() !== 'ver') {
          const control = tipo === 'oficinas' ? this.form.controls.oficinaId : this.form.controls.responsableId;
          if (!eliminando) control.setValue(dato.id); else if (control.value === registro?.id) control.setValue(0);
        }
        this.accionCatalogo.set(null); this.mensaje.set(eliminando ? 'Registro eliminado.' : 'Registro guardado.'); this.actualizar();
      }, error: (fallo: HttpErrorResponse) => {
        this.ocupado.set(false); this.errorCatalogo.set(fallo.error?.detail || fallo.error?.message || 'No se pudo guardar el catálogo.');
      }
    });
  }

  protected salir(confirmado = false): void {
    if (this.ocupado()) return;
    if (this.modo() !== 'ver' && !confirmado) { this.panel.set('salir'); return; }
    if (confirmado) { this.modo.set('ver'); this.accionCatalogo.set(null); }
    void this.router.navigateByUrl('/home');
  }
  public puedeSalir(): boolean {
    return this.modo() === 'ver' && !(this.accionCatalogo() && this.formCatalogo.dirty)
      || window.confirm('Hay cambios sin guardar. ¿Quieres salir y descartarlos?');
  }
  protected cancelarCatalogo(): void { if (this.descartarCatalogo()) this.accionCatalogo.set(null); }
  private descartarCatalogo(): boolean {
    return !this.accionCatalogo() || !this.formCatalogo.dirty || window.confirm('¿Descartar los cambios del catálogo sin guardar?');
  }
  private revision(): HttpHeaders { return new HttpHeaders({ 'If-Match': `"${this.seleccionado()?.revision}"` }); }
  private fechaHoy(): string {
    const hoy = new Date(); return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  }
  private fallo(fallo: HttpErrorResponse): void {
    this.ocupado.set(false);
    this.error.set(fallo.status === 412 ? 'El activo cambió. Cancela y vuelve a consultar antes de guardar.'
      : fallo.error?.detail || fallo.error?.message || 'No se pudo conectar con el servidor. Vuelve a intentarlo.');
  }
}
