import { Routes } from '@angular/router';

import { guestGuard } from '../../core/auth/auth.guard';

export const AUTH_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'UTFgo | Carona universitária',
    loadComponent: () =>
      import('./pages/landing/landing.page').then((module) => module.LandingPage),
  },
  {
    path: 'entrar',
    canActivate: [guestGuard],
    title: 'Entrar | UTFgo',
    loadComponent: () => import('./pages/login/login.page').then((module) => module.LoginPage),
  },
  {
    path: 'criar-conta',
    canActivate: [guestGuard],
    title: 'Criar conta | UTFgo',
    loadComponent: () =>
      import('./pages/register/register.page').then((module) => module.RegisterPage),
  },
];
