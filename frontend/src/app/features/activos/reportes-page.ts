import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

interface FilaActivo {
  codigo: string; descripcion: string; oficina: string; responsable: string;
  fechaIncorporacion: string; costoInicial: number; estadoRegistro: string;
}

@Component({
  selector: 'app-reportes-page',
  imports: [RouterLink],
  template: `
    <section>
      <header>ADMINISTRACIÓN DE ACTIVOS FIJOS</header>
      <h2>{{ respaldo ? 'RESPALDO DE DATOS' : 'REPORTE DE ACTIVOS FIJOS' }}</h2>
      @if (error()) { <p role="alert">{{ error() }}</p> }
      @if (ocupado()) { <p role="status">Consultando registros…</p> }
      @if (respaldo) {
        <p>Descarga una copia de los activos, oficinas, responsables y grupos registrados en el servidor.</p>
        <button type="button" (click)="descargarRespaldo()" [disabled]="ocupado() || !!error()">Descargar copia JSON</button>
      } @else {
        <div class="acciones"><button type="button" (click)="actualizar()" [disabled]="ocupado()">Actualizar</button>
          <button type="button" (click)="exportar()" [disabled]="ocupado() || !!error()">Exportar CSV</button></div>
        <div class="tabla"><table>
          <caption>Activos registrados: {{ activos().length }}</caption>
          <thead><tr><th>Código</th><th>Descripción</th><th>Oficina</th><th>Responsable</th><th>Fecha de adquisición</th><th>Costo inicial (Bs)</th><th>Estado</th></tr></thead>
          <tbody>@for (a of activos(); track a.codigo) {
            <tr><td>{{ a.codigo }}</td><td>{{ a.descripcion }}</td><td>{{ a.oficina }}</td><td>{{ a.responsable }}</td><td>{{ a.fechaIncorporacion }}</td><td>{{ importe(a.costoInicial) }}</td><td>{{ a.estadoRegistro }}</td></tr>
          } @empty { <tr><td colspan="7">No hay activos registrados.</td></tr> }</tbody>
          <tfoot><tr><th colspan="5">Total costo inicial (Bs)</th><td>{{ importe(total()) }}</td><td></td></tr></tfoot>
        </table></div>
      }
      <footer><a routerLink="/activos/asignacion">Volver a Activos fijos</a>
        <a href="/swagger-ui/index.html" target="_blank" rel="noopener">Abrir Swagger</a></footer>
    </section>`,
  styles: `
    :host { display:block;padding:16px;font:13px Arial,sans-serif;color:#234e72; }
    section{max-width:1100px;background:#f0f0f0;border:2px ridge #8babc5;box-shadow:3px 4px 9px #173c5a45;padding:0 14px 14px}
    header{margin:0 -14px;padding:6px;background:linear-gradient(#c3d7e6,#8daec8);color:#3b5267}
    h2{margin:0 -14px 18px;padding:12px;font-size:16px;text-align:center;color:white;background:linear-gradient(#5b90b9,#073359)}
    .acciones,footer{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0}
    button,a{font:inherit;border:1px outset #8aa6b9;background:linear-gradient(#86b1c5,#16455d);color:white;padding:6px 12px;cursor:pointer;text-decoration:none}
    button:disabled{opacity:.45;cursor:default}.tabla{overflow:auto}table{width:100%;border-collapse:collapse}caption{text-align:left;padding:8px;font-weight:bold}
    th{background:#1a527e;color:white}th,td{padding:7px;border:1px solid #8a9c9b;text-align:left}tbody{background:#e4ffe4}tfoot{background:#d8e8f5;font-weight:bold}[role=alert]{color:#a5191d}
    @media(max-width:600px){:host{padding:6px}th,td{padding:5px}section{padding:0 8px 8px}header,h2{margin-left:-8px;margin-right:-8px}}
  `,
})
export class ReportesPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  protected respaldo = false;
  protected readonly activos = signal<FilaActivo[]>([]);
  protected readonly error = signal('');
  protected readonly ocupado = signal(false);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => { this.respaldo = params.has('respaldo'); });
    this.actualizar();
  }

  protected actualizar(): void {
    this.ocupado.set(true); this.error.set('');
    this.http.get<FilaActivo[]>('/api/activos').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: datos => { this.activos.set(datos); this.ocupado.set(false); },
      error: () => { this.error.set('No se pudieron consultar los activos.'); this.ocupado.set(false); },
    });
  }

  protected total(): number { return this.activos().reduce((s, a) => s + Number(a.costoInicial ?? 0), 0); }
  protected importe(n: number): string { return Number(n ?? 0).toFixed(2); }

  protected exportar(): void {
    const filas: unknown[][] = [['Código', 'Descripción', 'Oficina', 'Responsable', 'Fecha de adquisición', 'Costo inicial (Bs)', 'Estado'],
      ...this.activos().map(a => [a.codigo, a.descripcion, a.oficina, a.responsable, a.fechaIncorporacion, a.costoInicial, a.estadoRegistro])];
    const csv = filas.map(f => f.map(v => {
      const valor = String(v ?? '');
      return '"' + (/^[=+@\-\t\r\n]/.test(valor) ? "'" : '') + valor.replaceAll('"', '""') + '"';
    }).join(';')).join('\r\n');
    this.descargar('\uFEFF' + csv, 'activos.csv', 'text/csv;charset=utf-8');
  }

  protected descargarRespaldo(): void {
    if (this.ocupado()) return;
    this.ocupado.set(true); this.error.set('');
    forkJoin({ activos: this.http.get('/api/activos'), oficinas: this.http.get('/api/oficinas'),
      responsables: this.http.get('/api/responsables'), grupos: this.http.get('/api/grupos'), auxiliares: this.http.get('/api/auxiliares') })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: datos => {
          this.descargar(JSON.stringify({ fecha: new Date().toISOString(), ...datos }, null, 2), 'respaldo-activos-final.json', 'application/json');
          this.ocupado.set(false);
        },
        error: () => { this.error.set('No se pudo obtener la copia completa. Vuelve a intentarlo.'); this.ocupado.set(false); },
      });
  }

  private descargar(contenido: string, nombre: string, tipo: string): void {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const enlace = document.createElement('a'); enlace.href = url; enlace.download = nombre; enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
