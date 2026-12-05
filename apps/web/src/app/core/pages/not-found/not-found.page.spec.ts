import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NotFoundPage } from './not-found.page';

describe('NotFoundPage', () => {
  let fixture: ComponentFixture<NotFoundPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(NotFoundPage);
    fixture.detectChanges();
  });

  it('explains that the page was not found and links back home', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toContain('Página não encontrada');
    expect(element.querySelector<HTMLAnchorElement>('a[href="/inicio"]')?.textContent).toContain(
      'Voltar para o início',
    );
  });
});
