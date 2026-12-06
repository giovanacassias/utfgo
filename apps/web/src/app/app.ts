import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConnectionService } from './core/connectivity/connection.service';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly offline = inject(ConnectionService).offline;
  protected readonly title = signal('web');
}
