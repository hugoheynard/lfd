import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type Binding, type Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

/** Un écran de la table monté seul, avec ses gestes d'essai. */
export interface Screen<T> {
  readonly fixture: ComponentFixture<T>;
  readonly host: HTMLElement;
  readonly http: HttpTestingController;
  readonly click: (selector: string) => Promise<void>;
  /** Le bouton qui porte ce texte : ceux de fold n'ont pas de repère à nous. */
  readonly press: (label: string) => Promise<void>;
  /** Laisse finir une réponse et le geste qui l'attendait. */
  readonly settled: () => Promise<void>;
  readonly type: (selector: string, value: string) => Promise<void>;
}

export function mount<T>(component: Type<T>, bindings: Binding[]): Screen<T> {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return screenOf(TestBed.createComponent(component, { bindings }));
}

export function screenOf<T>(fixture: ComponentFixture<T>): Screen<T> {
  const host: HTMLElement = fixture.nativeElement;
  fixture.detectChanges();
  const settle = async (): Promise<void> => {
    await Promise.resolve();
    fixture.detectChanges();
  };
  const press = async (button: HTMLElement | null | undefined, name: string): Promise<void> => {
    if (button === null || button === undefined) {
      throw new Error(`absent de l'écran : ${name}`);
    }
    button.click();
    await settle();
  };
  return {
    fixture,
    host,
    http: TestBed.inject(HttpTestingController),
    settled: async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    },
    click: (selector) => press(host.querySelector<HTMLElement>(selector), selector),
    press: (label) =>
      press(
        [...host.querySelectorAll('button')].find((one) => one.textContent.trim() === label),
        label,
      ),
    type: async (selector, value) => {
      const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
      if (field === null) {
        throw new Error(`champ absent : ${selector}`);
      }
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    },
  };
}
