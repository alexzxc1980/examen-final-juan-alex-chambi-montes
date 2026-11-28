import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, forkJoin } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';

interface Oficina {
  id: number;
  nombre: string;
  observacion: string | null;
}

interface Responsable {
  id: number;
  nombre: string;
  cargo: string;
  ci: string | null;
  oficinaId: number | null;
}

type Edicion = 'nuevaOficina' | 'editarOficina' | 'nuevoResponsable' | 'editarResponsable';

@Component({
  selector: 'app-oficinas-page',
  imports: [ReactiveFormsModule],
  templateUrl: './oficinas-page.html',
  styleUrl: './oficinas-page.scss',
})
export class OficinasPage implements OnInit {
  readonly embebido = input(false);
  readonly oficinaInicial = input(0);
  readonly cerrar = output<void>();
  readonly cambio = output<void>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly sesion = inject(AuthService).session;

  protected readonly oficinas = signal<Oficina[]>([]);
  protected readonly personas = signal<Responsable[]>([]);
  protected readonly oficinaId = signal<number | null>(null);
  protected readonly responsableId = signal<number | null>(null);
  protected readonly oficina = computed(() => this.oficinas().find(o => o.id === this.oficinaId()));
  protected readonly sinOficina = computed(() => this.personas().some(p => p.oficinaId == null));
  protected readonly filas = computed(() =>
    this.edicion() === 'nuevaOficina' ? [] : this.personas().filter(p => (p.oficinaId ?? null) === this.oficinaId())
  );
  protected readonly indice = computed(() => this.filas().findIndex(p => p.id === this.responsableId()));
  protected readonly responsable = computed(() => this.filas()[this.indice()]);

  protected readonly edicion = signal<Edicion | null>(null);
  protected readonly editandoOficina = computed(() =>
    this.edicion() === 'nuevaOficina' || this.edicion() === 'editarOficina'
  );
  protected readonly editandoPersona = computed(() =>
    this.edicion() === 'nuevoResponsable' || this.edicion() === 'editarResponsable'
  );
  protected readonly ocupado = signal(false);
  protected readonly cargado = signal(false);
  protected readonly error = signal('');
  protected readonly aviso = signal('');
  protected readonly baja = signal<'oficina' | 'responsable' | null>(null);
  protected readonly bloqueado = computed(() => this.ocupado() || !this.cargado() || !!this.edicion() || !!this.baja());
  protected readonly formOficina = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(65)]],
    observacion: ['', Validators.maxLength(4000)],
  });
  protected readonly formPersona = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(35)]],
    cargo: ['', [Validators.required, Validators.maxLength(35)]],
    ci: ['', Validators.maxLength(20)],
    oficinaId: [0, Validators.min(1)],
  });

  ngOnInit(): void {
    this.cargar(this.oficinaInicial() || null);
  }

  protected cargar(oficinaId = this.oficinaId(), personaId = this.responsableId()): void {
    this.error.set('');
    this.ocupado.set(true);
    forkJoin({
      oficinas: this.http.get<Oficina[]>('/api/oficinas'),
      personas: this.http.get<Responsable[]>('/api/responsables'),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ oficinas, personas }) => {
        this.oficinas.set(oficinas);
        this.personas.set(personas);
        let elegida: number | null = oficinas.find(o => o.id === oficinaId)?.id ?? oficinas[0]?.id ?? null;
        if (this.cargado() && oficinaId === null && this.sinOficina()) elegida = null;
        this.oficinaId.set(elegida);
        this.responsableId.set(this.filas().find(p => p.id === personaId)?.id ?? this.filas()[0]?.id ?? null);
        this.cargado.set(true);
        this.ocupado.set(false);
      },
      error: error => {
        this.cargado.set(false);
        this.fallo(error);
      },
    });
  }

  protected cambiarOficina(value: string): void {
    if (this.bloqueado()) return;
    this.oficinaId.set(value ? Number(value) : null);
    this.responsableId.set(this.filas()[0]?.id ?? null);
    this.limpiarMensajes();
  }

  protected irA(indice: number): void {
    const persona = this.filas()[indice];
    if (this.bloqueado() || !persona) return;
    this.responsableId.set(persona.id);
    this.limpiarMensajes();
    document.getElementById('responsable-' + persona.id)?.scrollIntoView({ block: 'nearest' });
  }

  protected editarOficina(nueva: boolean): void {
    if (this.bloqueado()) return;
    const actual = nueva ? null : this.oficina();
    if (!nueva && !actual) return;
    this.formOficina.reset({ nombre: actual?.nombre ?? '', observacion: actual?.observacion ?? '' });
    this.edicion.set(nueva ? 'nuevaOficina' : 'editarOficina');
    this.limpiarMensajes();
  }

  protected editarPersona(nueva: boolean): void {
    if (this.bloqueado() || (nueva && !this.oficina())) return;
    const actual = nueva ? null : this.responsable();
    if (!nueva && !actual) return;
    this.formPersona.reset({
      nombre: actual?.nombre ?? '',
      cargo: actual?.cargo ?? '',
      ci: actual?.ci ?? '',
      oficinaId: this.oficinaId() ?? 0,
    });
    this.edicion.set(nueva ? 'nuevoResponsable' : 'editarResponsable');
    this.limpiarMensajes();
  }

  protected deshacer(): void {
    if (this.ocupado()) return;
    this.edicion.set(null);
    this.baja.set(null);
    this.limpiarMensajes();
  }

  protected guardar(): void {
    if (this.ocupado() || !this.edicion()) return;
    if (this.editandoOficina()) {
      const nombre = this.formOficina.controls.nombre.value.trim();
      if (!nombre || this.formOficina.invalid) {
        this.error.set('Escribe el nombre de la oficina (hasta 65 caracteres).');
        return;
      }
      const cuerpo = { nombre, observacion: this.formOficina.controls.observacion.value.trim() };
      const id = this.oficinaId();
      const peticion = this.edicion() === 'nuevaOficina'
        ? this.http.post<Oficina>('/api/oficinas', cuerpo)
        : this.http.put<Oficina>('/api/oficinas/' + id, { ...cuerpo, id });
      this.ejecutar(peticion, guardada => {
        this.aviso.set('Oficina guardada.');
        this.cargar(guardada.id, this.responsableId());
      });
      return;
    }
    const datos = this.formPersona.getRawValue();
    const cuerpo = { ...datos, nombre: datos.nombre.trim(), cargo: datos.cargo.trim(), ci: datos.ci.trim() };
    if (!cuerpo.nombre || !cuerpo.cargo || this.formPersona.invalid) {
      this.error.set('Completa el nombre, el cargo y la oficina del responsable.');
      return;
    }
    const id = this.responsableId();
    const peticion = this.edicion() === 'nuevoResponsable'
      ? this.http.post<Responsable>('/api/responsables', cuerpo)
      : this.http.put<Responsable>('/api/responsables/' + id, { ...cuerpo, id });
    this.ejecutar(peticion, guardado => {
      this.aviso.set('Responsable guardado.');
      this.cargar(guardado.oficinaId, guardado.id);
    });
  }

  protected confirmarBaja(tipo: 'oficina' | 'responsable'): void {
    if (this.bloqueado()) return;
    this.limpiarMensajes();
    this.baja.set(tipo);
  }

  protected eliminar(): void {
    if (this.ocupado() || !this.baja()) return;
    const esOficina = this.baja() === 'oficina';
    const id = esOficina ? this.oficinaId() : this.responsableId();
    if (!id) return;
    const ruta = esOficina ? '/api/oficinas/' : '/api/responsables/';
    this.ejecutar(this.http.delete(ruta + id), () => {
      this.aviso.set(esOficina ? 'Oficina eliminada.' : 'Responsable eliminado.');
      this.cargar(esOficina ? this.oficinas().find(o => o.id !== id)?.id ?? null : this.oficinaId(), null);
    });
  }

  private ejecutar<T>(peticion: Observable<T>, fin: (registro: T) => void): void {
    this.ocupado.set(true);
    this.limpiarMensajes();
    peticion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: registro => {
        this.edicion.set(null);
        this.baja.set(null);
        this.cambio.emit();
        fin(registro);
      },
      error: error => {
        this.baja.set(null);
        this.fallo(error);
      },
    });
  }

  private limpiarMensajes(): void {
    this.error.set('');
    this.aviso.set('');
  }

  private fallo(error: HttpErrorResponse): void {
    this.ocupado.set(false);
    this.error.set(error.error?.detail || error.error?.message || 'No se pudo completar la operación.');
  }

  puedeSalir(): boolean {
    if (this.ocupado()) return false;
    const formulario = this.editandoOficina() ? this.formOficina : this.formPersona;
    return !this.edicion() || !formulario.dirty || window.confirm('¿Descartar los cambios sin guardar?');
  }

  protected salir(): void {
    if (this.embebido()) {
      if (this.puedeSalir()) this.cerrar.emit();
      return;
    }
    void this.router.navigateByUrl('/home');
  }
}
