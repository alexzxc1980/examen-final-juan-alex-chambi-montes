import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
interface Asignacion {
  codigo: string;
  descripcion: string;
  oficina: string;
  responsable: string;
}

@Component({
  imports: [ReactiveFormsModule],
  selector: 'app-asignacion-page',
  styleUrl: './asignacion-page.scss',
  templateUrl: './asignacion-page.html',
})
export class AsignacionPage {
  private readonly http = inject(HttpClient);

  protected readonly codigo = new FormControl('', {
    nonNullable: true
  });

  protected readonly form = new FormGroup({
    codigo: this.codigo
  });

  protected readonly asignacion = signal<Asignacion | null>(null);
  protected readonly buscando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected buscar(): void {
    if (this.buscando()) return;

    const codigo = this.codigo.value.trim();

    this.asignacion.set(null);
    this.error.set(null);

    if (!codigo || codigo.length > 15) {
      this.error.set('Escribe un código de hasta 15 caracteres.');
      return;
    }

    this.buscando.set(true);

    this.http.get<Asignacion>(
      `/api/activos/${encodeURIComponent(codigo)}/asignacion`
    ).subscribe({
      next: (datos) => {
        this.asignacion.set(datos);
        this.buscando.set(false);
      },
      error: (fallo) => {
        this.error.set(
          fallo.status === 404
            ? 'No se encontró el activo.'
            : 'No se pudo conectar con el servidor.'
        );
        this.buscando.set(false);
      }
    });
  }
}
