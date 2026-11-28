import { Routes } from '@angular/router';
import { authGuard } from '@core/auth/auth.guard';
import { Layout } from './layout/layout';
import type { OficinasPage } from './features/catalogos/oficinas-page';
import type { GruposPage } from './features/catalogos/grupos-page';
import type { AsignacionPage } from './features/activos/asignacion-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: '',
    component: Layout,
    canActivate: [authGuard],
    children: [
      {
        path: 'home',
        loadChildren: () =>
          import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
      },
      {
        path: 'activos/asignacion',
        canDeactivate: [(componente: AsignacionPage) => componente.puedeSalir()],
        loadComponent: () =>
          import('./features/activos/asignacion-page')
            .then((m) => m.AsignacionPage),
      },
      {
        path: 'catalogos/grupos',
        canDeactivate: [(page: GruposPage) => page.puedeSalir()],
        loadComponent: () => import('./features/catalogos/grupos-page').then(m => m.GruposPage),
      },
      {
        path: 'catalogos/oficinas',
        canDeactivate: [(page: OficinasPage) => page.puedeSalir()],
        loadComponent: () => import('./features/catalogos/oficinas-page').then(m => m.OficinasPage),
      },
      {
        path: 'activos/reportes',
        loadComponent: () => import('./features/activos/reportes-page').then(m => m.ReportesPage),
      },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
