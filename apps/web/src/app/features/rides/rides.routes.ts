import { inject } from '@angular/core';
import { RedirectCommand, ResolveFn, Router, Routes } from '@angular/router';
import { map } from 'rxjs';

import { RideDetails, RideService } from './services/ride.service';

const RIDE_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const rideDetailsResolver: ResolveFn<RideDetails | RedirectCommand> = (route) => {
  const rideService = inject(RideService);
  const router = inject(Router);

  const id = route.paramMap.get('id');
  if (!id || !RIDE_ID_PATTERN.test(id)) {
    return new RedirectCommand(router.parseUrl('/nao-encontrado'));
  }

  return rideService.getRideDetails(id).pipe(
    map((details) =>
      details.ride === null && details.error === null
        ? new RedirectCommand(router.parseUrl('/nao-encontrado'))
        : details,
    ),
  );
};

export const RIDES_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./pages/rides-list/rides-list.page').then((module) => module.RidesListPage),
  },
  {
    path: 'nova',
    loadComponent: () =>
      import('./pages/ride-create/ride-create.page').then((module) => module.RideCreatePage),
  },
  {
    path: ':id',
    resolve: { details: rideDetailsResolver },
    loadComponent: () =>
      import('./pages/ride-details/ride-details.page').then((module) => module.RideDetailsPage),
  },
];
