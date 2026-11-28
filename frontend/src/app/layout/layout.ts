import { Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { AboutDialog } from './about-dialog/about-dialog';

interface MenuItem {
  label: string;
  /** Índice de la letra subrayada (atajo). */
  mnemonic: number;
  action?: 'logout';
  disabled?: boolean;
  ruta?: string;
}

@Component({
  selector: 'app-layout',
  imports: [RouterOutlet, AboutDialog],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class Layout {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly session = this.auth.session;
  protected readonly sidebarOpen = signal(false);
  protected readonly aboutOpen = signal(false);
  protected rutaActual(): string | undefined {
    return this.router.lastSuccessfulNavigation()?.finalUrl?.toString();
  }

  private static readonly THEMES = [
    '1.PNG',
    '2.PNG',
    '3.PNG',
    '4.PNG',
    '5.PNG',
    '6.png',
    '7.PNG',
    '8.PNG',
    '9.PNG',
  ];

  protected readonly headerBackground = `url('assets/images/barravsiaf.jpg')`;

  protected readonly background =`url('assets/images/themes/${
    Layout.THEMES[Math.floor(Math.random() * Layout.THEMES.length)]
  }')`;

  protected readonly menu: MenuItem[] = [
    { label: 'Activos Fijos', ruta: '/activos/asignacion', mnemonic: 0 },
    { label: 'Grupos y Auxiliares', ruta: '/catalogos/grupos', mnemonic: 0 },
    { label: 'Oficinas y Responsables', ruta: '/catalogos/oficinas', mnemonic: 0 },
    { label: 'Generar Reportes', ruta: '/activos/reportes', mnemonic: 8 },
    { label: 'Administradores', mnemonic: 1, disabled: true },
    { label: 'Iniciar sesión', mnemonic: 0, action: 'logout' },
    { label: 'Respaldos BD', ruta: '/activos/reportes?respaldo=1', mnemonic: 10 },
    { label: 'Administrar Unidad', mnemonic: 1, disabled: true },
    { label: 'Localizacion BD', mnemonic: 0, disabled: true },
  ];

  protected toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  protected select(item: MenuItem): void {
    if (item.disabled) return;
    if (item.action === 'logout') {
      this.logout();
      return;
    }

    if (item.ruta) {
      this.router.navigateByUrl(item.ruta).then(navego => {
        if (navego) this.sidebarOpen.set(false);
      });
    }
  }
  protected logout(): void {
    this.router.navigateByUrl('/login').then(navego => {
      if (navego) this.auth.logout();
    });
  }
}
