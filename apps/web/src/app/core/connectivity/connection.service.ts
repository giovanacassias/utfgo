import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { fromEvent, map, merge, NEVER } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ConnectionService {
  private readonly browser = inject(DOCUMENT).defaultView;

  readonly offline = toSignal(
    this.browser
      ? merge(fromEvent(this.browser, 'offline'), fromEvent(this.browser, 'online')).pipe(
          map(() => this.isOffline()),
        )
      : NEVER,
    { initialValue: this.isOffline() },
  );

  private isOffline(): boolean {
    return this.browser?.navigator.onLine === false;
  }
}
