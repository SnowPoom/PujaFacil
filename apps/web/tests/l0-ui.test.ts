import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import type { Snippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '../src/lib/auth';

const authMock = vi.hoisted(() => {
  type Subscriber = (value: Session) => void;
  let current: Session = { state: 'anonymous', user: null };
  const subscribers = new Set<Subscriber>();

  const session = {
    subscribe(run: Subscriber): () => void {
      run(current);
      subscribers.add(run);
      return () => {
        subscribers.delete(run);
      };
    },
  };

  function setSession(next: Session): void {
    current = next;
    for (const sub of subscribers) sub(current);
  }

  const logout = vi.fn<() => Promise<void>>(async () => undefined);
  const bootstrap = vi.fn<() => Promise<void>>(async () => undefined);
  const refresh = vi.fn<() => Promise<boolean>>(async () => false);
  const accessToken = vi.fn<() => string | null>(() => null);

  return { session, setSession, logout, bootstrap, refresh, accessToken };
});

vi.mock('../src/lib/auth', () => ({
  session: authMock.session,
  logout: authMock.logout,
  bootstrap: authMock.bootstrap,
  refresh: authMock.refresh,
  accessToken: authMock.accessToken,
}));

import Header from '../src/components/layout/Header.svelte';
import Badge from '../src/components/ui/Badge.svelte';
import Button from '../src/components/ui/Button.svelte';
import Card from '../src/components/ui/Card.svelte';
import ConfirmDialog from '../src/components/ui/ConfirmDialog.svelte';
import EmptyState from '../src/components/ui/EmptyState.svelte';
import ErrorState from '../src/components/ui/ErrorState.svelte';
import Input from '../src/components/ui/Input.svelte';
import Loading from '../src/components/ui/Loading.svelte';
import Pagination from '../src/components/ui/Pagination.svelte';
import Table from '../src/components/ui/Table.svelte';

function textSnippet(text: string): Snippet {
  return createRawSnippet(() => ({
    render: () => `<span>${text}</span>`,
  }));
}

function tableSnippet(): Snippet {
  return createRawSnippet(() => ({
    render: () => '<tbody><tr><td>Reloj</td></tr></tbody>',
  }));
}

afterEach(() => {
  cleanup();
});

describe('componentes UI (L0)', () => {
  it('Button usa type="button" por defecto y gestiona loading y variantes', () => {
    const { rerender } = render(Button, {
      props: { children: textSnippet('Guardar') },
    });
    const btn = screen.getByRole('button', { name: 'Guardar' });
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.classList.contains('pf-btn')).toBe(true);

    rerender({ variant: 'danger', loading: true, children: textSnippet('Eliminar') });
    const loadingBtn = screen.getByRole('button', { name: 'Eliminar' });
    expect(loadingBtn.classList.contains('pf-btn-danger')).toBe(true);
    expect(loadingBtn.hasAttribute('disabled')).toBe(true);
    expect(loadingBtn.getAttribute('aria-busy')).toBe('true');
  });

  it('Input asocia label, hint y error con atributos de accesibilidad', () => {
    render(Input, {
      props: {
        label: 'Correo electrónico',
        name: 'email',
        required: true,
        hint: 'Usa tu correo institucional',
        error: 'Correo inválido',
      },
    });
    const input = screen.getByLabelText(/Correo electrónico/);
    expect(input.getAttribute('id')).toBe('email');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('email-hint email-error');
    expect(screen.getByRole('alert').textContent).toBe('Correo inválido');
    expect(screen.getByText('Usa tu correo institucional')).toBeTruthy();
  });

  it('Card renderiza contenido dentro de .pf-card', () => {
    const { container } = render(Card, {
      props: { children: textSnippet('Contenido tarjeta') },
    });
    const card = container.querySelector('.pf-card');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('Contenido tarjeta');
  });

  it('Badge aplica la variante solicitada', () => {
    render(Badge, {
      props: { variant: 'success', children: textSnippet('ACTIVA') },
    });
    const badge = screen.getByText('ACTIVA').closest('.pf-badge');
    expect(badge?.classList.contains('pf-badge--success')).toBe(true);
  });

  it('Loading expone aria-live="polite"', () => {
    render(Loading, { props: { message: 'Cargando lotes…' } });
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('Cargando lotes…');
  });

  it('ErrorState expone role="alert" y ejecuta reintento', async () => {
    const onRetry = vi.fn();
    render(ErrorState, {
      props: { message: 'Sin conexión con el servidor', onRetry },
    });
    expect(screen.getByRole('alert').textContent).toContain('Sin conexión con el servidor');
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('EmptyState muestra título, mensaje y acción opcional', async () => {
    const onAction = vi.fn();
    render(EmptyState, {
      props: {
        title: 'Sin artículos',
        message: 'Aún no registras lotes.',
        actionLabel: 'Crear artículo',
        onAction,
      },
    });
    expect(screen.getByText('Sin artículos')).toBeTruthy();
    expect(screen.getByText('Aún no registras lotes.')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Crear artículo' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('Table envuelve la tabla .pf-table en contenedor con scroll', () => {
    const { container } = render(Table, {
      props: { caption: 'Lotes', children: tableSnippet() },
    });
    expect(container.querySelector('.pf-table-wrap > table.pf-table')).not.toBeNull();
    expect(screen.getByText('Reloj')).toBeTruthy();
  });

  it('Pagination llama onChange al avanzar y retroceder y deshabilita límites', async () => {
    const onChange = vi.fn();
    const { rerender } = render(Pagination, {
      props: { page: 1, total: 25, pageSize: 10, onChange },
    });
    const prev = screen.getByRole('button', { name: 'Página anterior' });
    const next = screen.getByRole('button', { name: 'Página siguiente' });
    expect(prev.hasAttribute('disabled')).toBe(true);
    expect(next.hasAttribute('disabled')).toBe(false);

    await fireEvent.click(next);
    expect(onChange).toHaveBeenCalledWith(2);

    await rerender({ page: 3, total: 25, pageSize: 10, onChange });
    expect(screen.getByRole('button', { name: 'Página siguiente' }).hasAttribute('disabled')).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Página anterior' }));
    expect(onChange).toHaveBeenCalledWith(2);

    await rerender({ page: 1, total: 5, pageSize: 10, onChange });
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).toBeNull();
  });

  it('ConfirmDialog permite confirmar, cancelar y cerrar con Escape', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(ConfirmDialog, {
      props: {
        open: true,
        title: '¿Eliminar borrador?',
        message: 'Esta acción no se puede deshacer.',
        danger: true,
        onConfirm,
        onCancel,
      },
    });
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const titleId = dialog.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId ?? '')?.textContent).toBe('¿Eliminar borrador?');

    await fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

describe('Header (L0)', () => {
  beforeEach(() => {
    authMock.setSession({ state: 'anonymous', user: null });
    authMock.logout.mockReset();
    authMock.logout.mockResolvedValue(undefined);
  });

  it('en estado anónimo muestra catálogo, subastas, iniciar sesión y registro', () => {
    render(Header, { props: { pathname: '/' } });
    expect(screen.getByRole('link', { name: 'Catálogo' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Subastas' }).getAttribute('href')).toBe('/subastas');
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/iniciar-sesion');
    expect(screen.getByRole('link', { name: 'Registrarse' }).getAttribute('href')).toBe('/registro');
    expect(screen.queryByRole('link', { name: 'Panel' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  });

  it('usuario PENDIENTE ve badge, panel y perfil pero no opciones comerciales ni chat', () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-1',
        nombreCompleto: 'Ana Pérez',
        status: 'PENDIENTE',
        roles: ['COMPRADOR', 'VENDEDOR'],
      },
    });
    render(Header, { props: { pathname: '/panel' } });
    expect(screen.getByText('PENDIENTE')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Panel' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Mi perfil' }).getAttribute('href')).toBe('/perfil');
    expect(screen.queryByRole('link', { name: 'Mis artículos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Mis ofertas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Mis órdenes' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Notificaciones' })).toBeNull();
  });

  it('usuario ACTIVA muestra solo enlaces de sus roles, chat y notificaciones', () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-2',
        nombreCompleto: 'Luis Gómez',
        status: 'ACTIVA',
        roles: ['COMPRADOR'],
      },
    });
    render(Header, { props: { pathname: '/mis-ofertas' } });
    expect(screen.getByRole('link', { name: 'Mis ofertas' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Mis órdenes' }).getAttribute('href')).toBe('/mis-ordenes');
    expect(screen.getByRole('link', { name: 'Chat' }).getAttribute('href')).toBe('/chat');
    expect(screen.getByRole('link', { name: 'Notificaciones' }).getAttribute('href')).toBe('/notificaciones');
    expect(screen.queryByRole('link', { name: 'Mis artículos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Verificación' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Administración' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Auditoría' })).toBeNull();
  });

  it('permite cerrar sesión y tolera error si logout lanza excepción', async () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-3',
        nombreCompleto: 'María Torres',
        status: 'ACTIVA',
        roles: ['VENDEDOR'],
      },
    });
    authMock.logout.mockRejectedValueOnce(new Error('Autenticación pendiente'));
    render(Header, { props: { pathname: '/mis-articulos' } });
    expect(screen.getByRole('link', { name: 'Mis artículos' }).getAttribute('href')).toBe('/mis-articulos');

    await fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(authMock.logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('abre y cierra el menú móvil con botón y tecla Escape', async () => {
    render(Header, { props: { pathname: '/catalogo' } });
    const toggle = screen.getByRole('button', { name: 'Abrir menú' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('pf-mobile-menu');
    expect(document.getElementById('pf-mobile-menu')).toBeNull();

    await fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('pf-mobile-menu')).not.toBeNull();

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('pf-mobile-menu')).toBeNull();
  });
});
