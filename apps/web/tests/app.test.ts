import { render, screen } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App.svelte';
import { accessToken, session } from '../src/lib/auth';
import { matchRoute, routes } from '../src/routes';

describe('tabla de rutas', () => {
  it('no repite rutas', () => {
    expect(new Set(routes.map((route) => route.path)).size).toBe(routes.length);
  });

  it('prioriza rutas estáticas y extrae el identificador', () => {
    expect(matchRoute('/mis-articulos/nuevo')?.route.path).toBe('/mis-articulos/nuevo');
    expect(matchRoute('/subastas/cseed20260000000000000001')).toMatchObject({ id: 'cseed20260000000000000001' });
    expect(matchRoute('/subastas/')?.route.path).toBe('/subastas');
    expect(matchRoute('/subastas/a/b')).toBeNull();
    expect(matchRoute('/subastas/%E0%A4%A')).toBeNull();
    expect(matchRoute('/desconocida')).toBeNull();
  });

  it('todas las páginas existen y exportan un componente', async () => {
    for (const route of routes) expect((await route.load()).default).toBeTypeOf('function');
  });
});

describe('aplicación', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  it('muestra la página de la ruta con su parámetro', async () => {
    window.history.replaceState(null, '', '/subastas/lote-1');
    render(App);
    expect(await screen.findByText('Referencia: lote-1')).toBeTruthy();
  });

  it('informa una ruta inexistente', () => {
    window.history.replaceState(null, '', '/desconocida');
    render(App);
    expect(screen.getByText('Página no encontrada')).toBeTruthy();
  });

  it('no simula una sesión mientras la autenticación está pendiente', () => {
    render(App);
    expect(get(session).state).toBe('anonymous');
    expect(accessToken()).toBeNull();
  });
});
