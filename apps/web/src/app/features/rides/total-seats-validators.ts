import { ValidatorFn, Validators } from '@angular/forms';

import { MAX_TOTAL_SEATS, MIN_TOTAL_SEATS } from './models/ride-validation';

const integerSeats: ValidatorFn = (control) =>
  control.value === null || Number.isInteger(control.value) ? null : { integer: true };

export const totalSeatsValidators: ValidatorFn[] = [
  Validators.required,
  Validators.min(MIN_TOTAL_SEATS),
  Validators.max(MAX_TOTAL_SEATS),
  integerSeats,
];
