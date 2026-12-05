import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink],
  template: `
    <main class="mx-auto flex max-w-xl flex-col items-start gap-4 px-4 py-12">
      <h1 class="text-title font-bold text-text-primary">Página não encontrada</h1>
      <p class="text-body text-text-secondary">
        O endereço pode estar incorreto ou o conteúdo não está mais disponível.
      </p>
      <a
        routerLink="/inicio"
        class="min-h-11 rounded-control bg-primary px-4 py-3 text-small font-semibold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
      >
        Voltar para o início
      </a>
    </main>
  `,
})
export class NotFoundPage {}
