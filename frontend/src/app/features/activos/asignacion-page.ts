import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';

interface Oficina { id: number; nombre: string; }
interface Responsable extends Oficina { cargo: string; }
interface Grupo { codigo: number; nombre: string; depreciar: boolean; actualizar: boolean; }
interface Activo {
  codigo: string; descripcion: string; oficinaId: number; responsableId: number;
  codigoAdicional: string; fechaIncorporacion: string; grupo: string; auxiliar: string;
  estadoActivo: string; estadoRegistro: string; observaciones: string; costoInicial: number;
  depreciacionInicial: number; vidaUtil: number; depreciar: boolean; actualizar: boolean;
  rube: string; organismoFinanciador: string; numeroConvenio: string; entidad: string; unidad: string;
}
interface Asignacion extends Activo { oficina: string; responsable: string; cargo: string; revision: number; }

@Component({
  imports: [ReactiveFormsModule],
  selector: 'app-asignacion-page',
  styleUrl: './asignacion-page.scss',
  templateUrl: './asignacion-page.html',
})
export class AsignacionPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  protected readonly codigo = new FormControl('', { nonNullable: true });
  protected readonly activos = signal<Asignacion[]>([]);
  protected readonly seleccionado = signal<Asignacion | null>(null);
  protected readonly oficinas = signal<Oficina[]>([]);
  protected readonly responsables = signal<Responsable[]>([]);
  protected readonly grupos = signal<Grupo[]>([]);
  protected readonly modo = signal<'ver' | 'nuevo' | 'editar'>('ver');
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  protected readonly mensaje = signal('');
  protected readonly confirmarBorrado = signal(false);
  protected readonly agregandoResponsable = signal(false);
  protected readonly errorResponsable = signal('');
  protected readonly formResponsable = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(35)]],
    cargo: ['', [Validators.required, Validators.maxLength(35)]]
  });
  protected readonly form = this.fb.group({
    codigo: ['', [Validators.required, Validators.pattern('[A-Z0-9][A-Z0-9._-]{0,14}')]],
    descripcion: ['', [Validators.required, Validators.maxLength(150)]],
    oficinaId: [1, [Validators.required, Validators.min(1)]],
    responsableId: [1, [Validators.required, Validators.min(1)]],
    fechaIncorporacion: ['', Validators.required],
    costoInicial: [0, [Validators.required, Validators.min(0)]],
    grupo: ['', Validators.required], auxiliar: ['PROYECTOR', Validators.maxLength(50)],
    estadoActivo: ['Bueno', Validators.required], estadoRegistro: ['ELABORADO'],
    codigoAdicional: ['', Validators.maxLength(15)], observaciones: ['', Validators.maxLength(4000)],
    depreciacionInicial: [0, [Validators.required, Validators.min(0)]],
    vidaUtil: [8, [Validators.required, Validators.min(0.01)]],
    depreciar: [true], actualizar: [true], rube: ['', Validators.maxLength(15)],
    organismoFinanciador: ['', Validators.maxLength(10)], numeroConvenio: ['', Validators.maxLength(10)],
    entidad: ['0143'], unidad: ['1']
  });

  ngOnInit(): void {
    this.actualizar();
  }

  protected actualizar(): void {
    this.ocupado.set(true);
    forkJoin({
      activos: this.http.get<Asignacion[]>('/api/activos'),
      oficinas: this.http.get<Oficina[]>('/api/oficinas'),
      responsables: this.http.get<Responsable[]>('/api/responsables'),
      grupos: this.http.get<Grupo[]>('/api/grupos')
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: datos => {
        this.activos.set(datos.activos); this.oficinas.set(datos.oficinas);
        this.responsables.set(datos.responsables); this.grupos.set(datos.grupos);
        const anterior = this.seleccionado();
        if (this.modo() === 'ver' && anterior) {
          this.seleccionado.set(datos.activos.find(a => a.codigo === anterior.codigo) ?? null);
        }
        this.ocupado.set(false); this.error.set('');
      },
      error: fallo => this.fallo(fallo)
    });
  }

  protected buscar(): void {
    const codigo = this.codigo.value.trim();
    if (!codigo) { this.actualizar(); return; }
    this.ocupado.set(true); this.error.set(''); this.mensaje.set('');
    this.http.get<Asignacion>(`/api/activos/${encodeURIComponent(codigo)}/asignacion`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: dato => { this.ver(dato); this.ocupado.set(false); },
        error: fallo => { this.seleccionado.set(null); this.fallo(fallo); }
      });
  }

  protected ver(activo: Asignacion): void {
    this.seleccionado.set(activo); this.codigo.setValue(activo.codigo);
    this.error.set(''); this.mensaje.set(''); this.confirmarBorrado.set(false);
  }

  protected nuevo(): void {
    const usados = new Set(this.activos().map(a => a.codigo));
    let numero = 1;
    while (usados.has(`PROY-${String(numero).padStart(3, '0')}`)) numero++;
    const hoy = new Date();
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.form.reset({ codigo: `PROY-${String(numero).padStart(3, '0')}`, descripcion: `Proyector ${numero}`,
      oficinaId: this.oficinas()[0]?.id ?? 1, responsableId: this.responsables()[0]?.id ?? 1,
      fechaIncorporacion: fecha, costoInicial: 0, grupo: 'MUEBLES Y ENSERES DE OFICINA', auxiliar: 'PROYECTOR',
      estadoActivo: 'Bueno', estadoRegistro: 'ELABORADO', codigoAdicional: '', observaciones: '',
      depreciacionInicial: 0, vidaUtil: 8, depreciar: true, actualizar: true,
      rube: '', organismoFinanciador: '', numeroConvenio: '', entidad: '0143', unidad: '1' });
    this.modo.set('nuevo'); this.error.set(''); this.mensaje.set(''); this.confirmarBorrado.set(false);
    this.cancelarResponsable();
  }

  protected modificar(): void {
    const actual = this.seleccionado();
    if (!actual || actual.estadoRegistro !== 'ELABORADO') return;
    this.form.patchValue(actual); this.modo.set('editar');
    this.error.set(''); this.mensaje.set(''); this.confirmarBorrado.set(false);
    this.cancelarResponsable();
  }

  protected nuevoResponsable(): void {
    this.formResponsable.reset(); this.errorResponsable.set(''); this.agregandoResponsable.set(true);
  }

  protected cancelarResponsable(): void {
    this.agregandoResponsable.set(false); this.errorResponsable.set('');
  }

  protected guardarResponsable(): void {
    if (this.ocupado()) return;
    const datos = this.formResponsable.getRawValue();
    datos.nombre = datos.nombre.trim(); datos.cargo = datos.cargo.trim();
    if (this.formResponsable.invalid || !datos.nombre || !datos.cargo) {
      this.formResponsable.markAllAsTouched();
      this.errorResponsable.set('Escribe el nombre y el cargo (máximo 35 caracteres cada uno).'); return;
    }
    this.ocupado.set(true); this.errorResponsable.set('');
    this.http.post<Responsable>('/api/responsables', datos).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: responsable => {
        this.responsables.update(lista => [...lista, responsable].sort((a, b) => a.id - b.id));
        this.form.controls.responsableId.setValue(responsable.id);
        this.cancelarResponsable(); this.ocupado.set(false);
      },
      error: (fallo: HttpErrorResponse) => {
        this.ocupado.set(false);
        this.errorResponsable.set(fallo.error?.detail || fallo.error?.message || 'No se pudo guardar el responsable. Vuelve a intentarlo.');
      }
    });
  }

  protected cambiarGrupo(): void {
    const grupo = this.grupos().find(g => g.nombre === this.form.controls.grupo.value);
    if (grupo) this.form.patchValue({ depreciar: grupo.depreciar, actualizar: grupo.actualizar });
  }

  protected guardar(): void {
    if (this.ocupado()) return;
    if (this.agregandoResponsable()) { this.error.set('Guarda el nuevo responsable o cancela su registro antes de guardar el activo.'); return; }
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Completa los campos y revisa el código (máximo 15 caracteres).'); return; }
    const datos = this.form.getRawValue();
    datos.descripcion = datos.descripcion.trim(); datos.auxiliar = datos.auxiliar.trim() || 'PROYECTOR';
    if (!datos.descripcion || datos.depreciacionInicial > datos.costoInicial) {
      this.error.set('Revisa la descripción y que la depreciación inicial no supere el costo.'); return;
    }
    this.ocupado.set(true); this.error.set('');
    const actual = this.seleccionado();
    const peticion = this.modo() === 'nuevo'
      ? this.http.post<Asignacion>('/api/activos', datos)
      : this.http.put<Asignacion>(`/api/activos/${encodeURIComponent(datos.codigo)}`, datos,
          { headers: new HttpHeaders({ 'If-Match': `"${actual?.revision}"` }) });
    peticion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: dato => { this.modo.set('ver'); this.ver(dato); this.mensaje.set('Activo guardado.'); this.ocupado.set(false); this.actualizar(); },
      error: fallo => this.fallo(fallo)
    });
  }

  protected eliminar(): void {
    const actual = this.seleccionado();
    if (!actual || this.ocupado() || actual.estadoRegistro !== 'ELABORADO') return;
    this.ocupado.set(true);
    this.http.delete(`/api/activos/${encodeURIComponent(actual.codigo)}`,
      { headers: new HttpHeaders({ 'If-Match': `"${actual.revision}"` }) })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.seleccionado.set(null); this.confirmarBorrado.set(false); this.ocupado.set(false);
          this.codigo.setValue(''); this.mensaje.set('Activo eliminado.'); this.actualizar(); },
        error: fallo => { this.confirmarBorrado.set(false); this.fallo(fallo); }
      });
  }

  protected cancelar(): void { this.modo.set('ver'); this.error.set(''); this.cancelarResponsable(); this.actualizar(); }

  private fallo(fallo: HttpErrorResponse): void {
    this.ocupado.set(false);
    const detalle = fallo.error?.detail || fallo.error?.message;
    this.error.set(fallo.status === 404 ? 'No se encontró el activo.' : fallo.status === 412
      ? 'El activo cambió. Cancela la edición y vuelve a seleccionarlo antes de guardar.'
      : detalle || 'No se pudo conectar con el servidor. Vuelve a intentarlo.');
  }
}
