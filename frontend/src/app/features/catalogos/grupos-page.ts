import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';

interface Grupo {
  codigo: number;
  nombre: string;
  vidaUtil: number | null;
  observaciones: string | null;
  depreciar: boolean;
  actualizar: boolean;
}

interface Auxiliar {
  codigo: number;
  nombre: string;
}

type Edicion = 'nuevo' | 'modificar' | null;

@Component({
  selector: 'app-grupos-page',
  imports: [ReactiveFormsModule],
  templateUrl: './grupos-page.html',
  styleUrl: './grupos-page.scss',
})
export class GruposPage implements OnInit {
  protected readonly sesion = inject(AuthService).session;
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly grupos = signal<Grupo[]>([]);
  protected readonly grupo = signal<Grupo | null>(null);
  protected readonly auxiliares = signal<Auxiliar[]>([]);
  protected readonly seleccionado = signal<number | null>(null);
  protected readonly edicion = signal<Edicion>(null);
  protected readonly nombre = new FormControl('', { nonNullable: true });
  protected readonly ocupado = signal(false);
  protected readonly disponible = signal(false);
  protected readonly confirmarBaja = signal(false);
  protected readonly error = signal('');
  protected readonly aviso = signal('');
  protected readonly filasVacias = computed(() => {
    const filas = this.auxiliares().length + (this.edicion() === 'nuevo' ? 1 : 0);
    return Array.from({ length: Math.max(0, 8 - filas) }, (_, i) => i);
  });

  @ViewChild('editorNombre') set enfocarEditor(ref: ElementRef<HTMLInputElement> | undefined) {
    if (ref) {
      ref.nativeElement.focus();
      ref.nativeElement.select();
    }
  }

  ngOnInit(): void {
    this.cargarGrupos();
  }

  protected cargarGrupos(): void {
    this.ocupado.set(true);
    this.error.set('');
    this.http.get<Grupo[]>('/api/grupos').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: grupos => {
        this.grupos.set(grupos);
        const inicial = grupos[0];
        if (inicial) this.cargarAuxiliares(inicial);
        else this.ocupado.set(false);
      },
      error: fallo => this.mostrarError(fallo, 'No se pudieron cargar los grupos.'),
    });
  }

  protected cambiarGrupo(evento: Event): void {
    const codigo = Number((evento.target as HTMLSelectElement).value);
    const elegido = this.grupos().find(grupo => grupo.codigo === codigo);
    if (elegido && !this.edicion() && !this.ocupado()) this.cargarAuxiliares(elegido);
  }

  private cargarAuxiliares(grupo: Grupo): void {
    this.grupo.set(grupo);
    this.ocupado.set(true);
    this.disponible.set(false);
    this.confirmarBaja.set(false);
    this.error.set('');
    this.aviso.set('');
    this.seleccionado.set(null);
    this.auxiliares.set([]);
    this.http.get<Auxiliar[]>(this.ruta(grupo)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: auxiliares => {
        this.auxiliares.set(auxiliares);
        this.seleccionado.set(auxiliares[0]?.codigo ?? null);
        this.disponible.set(true);
        this.ocupado.set(false);
      },
      error: fallo => this.mostrarError(fallo, 'No se pudieron cargar los auxiliares.'),
    });
  }

  protected reintentar(): void {
    const grupo = this.grupo();
    if (grupo) this.cargarAuxiliares(grupo);
    else this.cargarGrupos();
  }

  protected seleccionar(codigo: number): void {
    if (this.edicion() || this.confirmarBaja() || this.ocupado()) return;
    this.seleccionado.set(codigo);
    this.aviso.set('');
    this.error.set('');
  }

  protected iniciarEdicion(accion: Exclude<Edicion, null>): void {
    if (!this.disponible() || this.ocupado() || this.edicion()) return;
    const auxiliar = this.auxiliares().find(item => item.codigo === this.seleccionado());
    if (accion === 'modificar' && !auxiliar) return;
    this.nombre.reset(accion === 'nuevo' ? '' : auxiliar!.nombre);
    this.edicion.set(accion);
    this.error.set('');
    this.aviso.set('');
  }

  protected guardar(): void {
    const grupo = this.grupo();
    const accion = this.edicion();
    if (!grupo || !accion || this.ocupado()) return;
    const nombre = this.nombre.value.trim();
    if (!nombre) {
      this.error.set('Escribe el nombre del auxiliar.');
      return;
    }
    const url = this.ruta(grupo);
    const solicitud = accion === 'nuevo'
      ? this.http.post<Auxiliar>(url, { nombre })
      : this.http.put<Auxiliar>(url + '/' + this.seleccionado(), { nombre });
    this.ocupado.set(true);
    this.error.set('');
    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: guardado => {
        this.auxiliares.update(lista => [...lista.filter(a => a.codigo !== guardado.codigo), guardado].sort((a, b) => a.codigo - b.codigo));
        this.seleccionado.set(guardado.codigo);
        this.edicion.set(null);
        this.aviso.set('Auxiliar guardado.');
        this.ocupado.set(false);
      },
      error: fallo => this.mostrarError(fallo, 'No se pudo guardar el auxiliar.'),
    });
  }

  protected deshacer(): void {
    if (this.ocupado()) return;
    this.edicion.set(null);
    this.error.set('');
    this.aviso.set('');
    this.nombre.reset();
  }

  protected eliminar(): void {
    const grupo = this.grupo();
    const codigo = this.seleccionado();
    if (!grupo || codigo == null || !this.confirmarBaja() || this.ocupado()) return;
    this.ocupado.set(true);
    this.error.set('');
    this.http.delete(this.ruta(grupo) + '/' + codigo).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.auxiliares.update(lista => lista.filter(a => a.codigo !== codigo));
        this.seleccionado.set(this.auxiliares()[0]?.codigo ?? null);
        this.confirmarBaja.set(false);
        this.aviso.set('Auxiliar eliminado.');
        this.ocupado.set(false);
      },
      error: fallo => {
        this.confirmarBaja.set(false);
        this.mostrarError(fallo, 'No se pudo eliminar el auxiliar.');
      },
    });
  }

  puedeSalir(): boolean {
    return !this.ocupado() && (!this.edicion() || !this.nombre.dirty || window.confirm('¿Salir sin guardar los cambios del auxiliar?'));
  }

  protected salir(): void {
    void this.router.navigateByUrl('/home');
  }

  private ruta(grupo: Grupo): string {
    return '/api/grupos/' + grupo.codigo + '/auxiliares';
  }

  private mostrarError(fallo: HttpErrorResponse, mensaje: string): void {
    this.error.set(fallo.error?.detail || fallo.error?.message || mensaje);
    this.ocupado.set(false);
  }
}
