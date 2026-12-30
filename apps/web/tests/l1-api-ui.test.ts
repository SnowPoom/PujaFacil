import type { Paginated } from '@pf/contracts';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '../src/lib/auth';

const authMock = vi.hoisted(() => {
  type Subscriber = (value: Session) => void;
  let current: Session = { state: 'anonymous', user: null };
  let token: string | null = null;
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

  function setToken(next: string | null): void {
    token = next;
  }

  const refresh = vi.fn<() => Promise<boolean>>(async () => false);
  const accessToken = vi.fn<() => string | null>(() => token);
  const bootstrap = vi.fn<() => Promise<void>>(async () => undefined);
  const logout = vi.fn<() => Promise<void>>(async () => undefined);

  return { session, setSession, setToken, refresh, accessToken, bootstrap, logout };
});

vi.mock('../src/lib/auth', () => ({
  session: authMock.session,
  refresh: authMock.refresh,
  accessToken: authMock.accessToken,
  bootstrap: authMock.bootstrap,
  logout: authMock.logout,
}));

import ArticleFormPage from '../src/features/articles/ArticleFormPage.svelte';
import MyArticlesPage from '../src/features/articles/MyArticlesPage.svelte';
import {
  validateArticleForm,
  type ArticleFormValues,
  type ArticlePrivate,
  type ArticlePublic,
} from '../src/features/articles/validation';
import { api, ApiError } from '../src/lib/api';
import CatalogPage from '../src/pages/CatalogPage.svelte';
import PanelPage from '../src/pages/PanelPage.svelte';

const VALID_FORM: ArticleFormValues = {
  title: 'Reloj Omega vintage 1968',
  description: 'Reloj mecánico de cuerda manual en excelente estado de conservación.',
  category: 'Relojería',
  condition: 'Excelente estado',
  provenance: 'Adquirido en subasta familiar en Quito en 1995.',
  initialPrice: '1250.00',
};

const FIXTURE_PUBLIC: ArticlePublic = {
  id: 'art-1',
  title: 'Reloj Omega vintage 1968',
  description: 'Reloj mecánico de cuerda manual en excelente estado de conservación.',
  category: 'Relojería',
  condition: 'Excelente estado',
  provenance: 'Adquirido en subasta familiar en Quito en 1995.',
  initialPrice: '1250.00',
  status: 'APROBADO',
  photos: [
    {
      id: 'file-1',
      kind: 'FOTO',
      status: 'APROBADO',
      url: '/api/commercial/files/file-1',
      version: 1,
    },
  ],
};

const FIXTURE_PRIVATE: ArticlePrivate = {
  ...FIXTURE_PUBLIC,
  status: 'BORRADOR',
  certificates: [],
  reviewStatus: null,
  version: 2,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function paginated<T>(items: T[], total = items.length, page = 1, pageSize = 12): Paginated<T> {
  return { items, total, page, pageSize };
}

beforeEach(() => {
  authMock.setSession({ state: 'anonymous', user: null });
  authMock.setToken(null);
  authMock.refresh.mockReset();
  authMock.refresh.mockResolvedValue(false);
  authMock.accessToken.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('api.ts (L1)', () => {
  it('desempaqueta { ok: true, data }, agrega Authorization y X-Request-Id y antepone /api/', async () => {
    authMock.setToken('tok-abc');
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true, data: { okValue: 42 } }));
    vi.stubGlobal('fetch', fetchMock);

    const data = await api<{ okValue: number }>('commercial/public/articles', {
      requestId: 'req-123',
    });

    expect(data).toEqual({ okValue: 42 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/commercial/public/articles');
    expect(init.credentials).toBe('same-origin');
    const headers = init.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer tok-abc');
    expect(headers.get('X-Request-Id')).toBe('req-123');
  });

  it('envía JSON con Content-Type y FormData sin forzar Content-Type', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true, data: { id: '1' } }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await api('/api/commercial/articles', { method: 'POST', body: VALID_FORM });
    const jsonInit = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((jsonInit.headers as Headers).get('Content-Type')).toBe('application/json');
    expect(jsonInit.body).toBe(JSON.stringify(VALID_FORM));

    const fd = new FormData();
    fd.append('kind', 'FOTO');
    await api('/api/commercial/articles/1/files', { method: 'POST', body: fd });
    const fdInit = (fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1];
    expect((fdInit.headers as Headers).get('Content-Type')).toBeNull();
    expect(fdInit.body).toBe(fd);
  });

  it('rechaza URLs absolutas a servicios internos', async () => {
    await expect(api('http://127.0.0.1:4102/api/commercial/articles')).rejects.toMatchObject({
      code: 'INVALID_URL',
      status: 400,
    });
  });

  it('mapea errores HTTP y de red a ApiError sin exponer HTML', async () => {
    for (const status of [403, 404, 409, 429, 503]) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('<html>error</html>', { status })),
      );
      await expect(api('/api/commercial/articles')).rejects.toBeInstanceOf(ApiError);
      try {
        await api('/api/commercial/articles');
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        const apiErr = err as ApiError;
        expect(apiErr.status).toBe(status);
        expect(apiErr.message).not.toContain('<html>');
      }
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(api('/api/commercial/articles')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    });
  });

  it('en 401 llama refresh() una vez y reintenta GET y POST con requestId', async () => {
    authMock.setToken('expired');
    authMock.refresh.mockImplementationOnce(async () => {
      authMock.setToken('fresh');
      return true;
    });

    const getFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Expirado' } }, 401))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: { items: [] } }));
    vi.stubGlobal('fetch', getFetch);

    const getRes = await api<{ items: unknown[] }>('/api/commercial/articles');
    expect(getRes).toEqual({ items: [] });
    expect(authMock.refresh).toHaveBeenCalledTimes(1);
    expect(getFetch).toHaveBeenCalledTimes(2);
    expect(((getFetch.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Headers).get('Authorization')).toBe(
      'Bearer fresh',
    );

    authMock.refresh.mockReset();
    authMock.refresh.mockResolvedValueOnce(true);
    const postFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Expirado' } }, 401))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: { created: true } }, 201));
    vi.stubGlobal('fetch', postFetch);

    const postRes = await api<{ created: boolean }>('/api/commercial/articles', {
      method: 'POST',
      body: VALID_FORM,
      requestId: 'idem-1',
    });
    expect(postRes).toEqual({ created: true });
    expect(authMock.refresh).toHaveBeenCalledTimes(1);
    expect(postFetch).toHaveBeenCalledTimes(2);
  });

  it('en 401 NO reintenta POST sin requestId', async () => {
    authMock.refresh.mockResolvedValueOnce(true);
    const fetchMock = vi.fn(async () =>
      jsonResponse({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Expirado' } }, 401),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      api('/api/commercial/articles', { method: 'POST', body: VALID_FORM }),
    ).rejects.toMatchObject({ status: 401 });
    expect(authMock.refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('validateArticleForm (L1)', () => {
  it('acepta valores válidos sin errores', () => {
    expect(validateArticleForm(VALID_FORM)).toEqual({});
  });

  it('detecta campos vacíos y longitudes inválidas', () => {
    const emptyErrors = validateArticleForm({
      title: ' ',
      description: '',
      category: '',
      condition: '',
      provenance: '',
      initialPrice: '',
    });
    expect(Object.keys(emptyErrors).sort()).toEqual(
      ['category', 'condition', 'description', 'initialPrice', 'provenance', 'title'],
    );

    const shortErrors = validateArticleForm({
      title: 'Abc',
      description: 'Muy corta',
      category: 'A',
      condition: 'Ok',
      provenance: 'Corto',
      initialPrice: '10.00',
    });
    expect(shortErrors.title).toBeTruthy();
    expect(shortErrors.description).toBeTruthy();
    expect(shortErrors.category).toBeTruthy();
    expect(shortErrors.condition).toBeTruthy();
    expect(shortErrors.provenance).toBeTruthy();
    expect(shortErrors.initialPrice).toBeUndefined();
  });

  it('rechaza formatos inválidos de initialPrice', () => {
    for (const badPrice of ['10', '10.5', '0.00', '-5.00', 'abc']) {
      const errors = validateArticleForm({ ...VALID_FORM, initialPrice: badPrice });
      expect(errors.initialPrice).toBeTruthy();
    }
  });
});

describe('CatalogPage (L1)', () => {
  it('carga artículos, filtra y pagina con query params', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        ok: true,
        data: paginated([FIXTURE_PUBLIC], 25, 1, 12),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(CatalogPage);
    expect(await screen.findByText(FIXTURE_PUBLIC.title)).toBeTruthy();
    expect(screen.getByText('$1250.00 USD')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver detalle' }).getAttribute('href')).toBe('/articulos/art-1');

    await fireEvent.input(screen.getByLabelText('Buscar'), { target: { value: 'Omega' } });
    await fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'APROBADO' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => {
      const lastUrl = (fetchMock.mock.calls.at(-1) as unknown as [string])[0];
      expect(lastUrl).toContain('q=Omega');
      expect(lastUrl).toContain('status=APROBADO');
      expect(lastUrl).toContain('page=1');
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await waitFor(() => {
      const lastUrl = (fetchMock.mock.calls.at(-1) as unknown as [string])[0];
      expect(lastUrl).toContain('page=2');
    });
  });

  it('muestra estado vacío y error con botón reintentar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: true, data: paginated([], 0, 1, 12) })),
    );
    render(CatalogPage);
    expect(await screen.findByText('No hay artículos disponibles')).toBeTruthy();

    cleanup();
    const retryFetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: paginated([FIXTURE_PUBLIC], 1, 1, 12) }));
    vi.stubGlobal('fetch', retryFetch);

    render(CatalogPage);
    expect(await screen.findByRole('alert')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(FIXTURE_PUBLIC.title)).toBeTruthy();
  });
});

describe('PanelPage (L1)', () => {
  it('muestra accesos de invitado cuando es anónimo', () => {
    render(PanelPage);
    expect(screen.getByText('Inicia sesión para acceder a tu panel')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/iniciar-sesion');
  });

  it('usuario PENDIENTE ve aviso de activación sin opciones comerciales ni chat', () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-1',
        nombreCompleto: 'Ana Pérez',
        status: 'PENDIENTE',
        roles: ['COMPRADOR', 'VENDEDOR'],
      },
    });
    render(PanelPage);
    expect(screen.getByText('PENDIENTE')).toBeTruthy();
    expect(screen.getByText(/Cuenta pendiente de activación/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mi perfil' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Mis artículos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
  });

  it('usuario ACTIVA ve tarjetas de sus roles y comunicación', () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-2',
        nombreCompleto: 'Carlos Ruiz',
        status: 'ACTIVA',
        roles: ['VENDEDOR', 'AUDITOR'],
      },
    });
    render(PanelPage);
    expect(screen.getByRole('link', { name: 'Mis artículos' }).getAttribute('href')).toBe('/mis-articulos');
    expect(screen.getByRole('link', { name: 'Nuevo artículo' }).getAttribute('href')).toBe('/mis-articulos/nuevo');
    expect(screen.getByRole('link', { name: 'Ver auditoría' }).getAttribute('href')).toBe('/auditoria');
    expect(screen.getByRole('link', { name: 'Chat' }).getAttribute('href')).toBe('/chat');
    expect(screen.queryByRole('link', { name: 'Ir a administración' })).toBeNull();
  });
});

describe('ArticleFormPage (L1)', () => {
  it('valida en cliente antes de enviar y muestra aviso de borrador antes de adjuntos', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(ArticleFormPage);
    expect(screen.getByText(/Primero guarda el borrador del artículo/)).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(screen.getByText('El título es obligatorio.')).toBeTruthy();
    expect(screen.getByText('El precio inicial es obligatorio.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envía POST /api/commercial/articles y maneja conflicto 409', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: FIXTURE_PRIVATE }, 201))
      .mockResolvedValueOnce(
        jsonResponse({ ok: false, error: { code: 'CONFLICT', message: 'Versión desactualizada' } }, 409),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(ArticleFormPage);
    await fireEvent.input(screen.getByLabelText(/Título/), { target: { value: VALID_FORM.title } });
    await fireEvent.input(screen.getByLabelText(/Descripción/), { target: { value: VALID_FORM.description } });
    await fireEvent.input(screen.getByLabelText(/Categoría/), { target: { value: VALID_FORM.category } });
    await fireEvent.input(screen.getByLabelText(/Condición/), { target: { value: VALID_FORM.condition } });
    await fireEvent.input(screen.getByLabelText(/Procedencia/), { target: { value: VALID_FORM.provenance } });
    await fireEvent.input(screen.getByLabelText(/Precio inicial/), { target: { value: VALID_FORM.initialPrice } });

    await fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText(/Borrador creado correctamente/)).toBeTruthy();
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe('/api/commercial/articles');

    await fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText(/Actualiza y vuelve a intentar/i)).toBeTruthy();
  });
});

describe('MyArticlesPage (L1)', () => {
  it('renderiza artículos propios en tabla para vendedor activo', async () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-vendor',
        nombreCompleto: 'Elena Vendedora',
        status: 'ACTIVA',
        roles: ['VENDEDOR'],
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: true, data: paginated([FIXTURE_PRIVATE], 1, 1, 10) })),
    );

    render(MyArticlesPage);
    expect(await screen.findByText(FIXTURE_PRIVATE.title)).toBeTruthy();
    expect(screen.getByText('v2')).toBeTruthy();
    expect(screen.getByRole('link', { name: '+ Nuevo artículo' }).getAttribute('href')).toBe('/mis-articulos/nuevo');
    expect(screen.getByRole('link', { name: 'Ver' }).getAttribute('href')).toBe('/mis-articulos/art-1');
  });

  it('muestra estado vacío y estado de error con reintento', async () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-vendor',
        nombreCompleto: 'Elena Vendedora',
        status: 'ACTIVA',
        roles: ['VENDEDOR'],
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: true, data: paginated([], 0, 1, 10) })),
    );
    render(MyArticlesPage);
    expect(await screen.findByText('Sin artículos registrados')).toBeTruthy();

    cleanup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Servicio no disponible' } }, 503))
      .mockResolvedValueOnce(jsonResponse({ ok: true, data: paginated([FIXTURE_PRIVATE], 1, 1, 10) }));
    vi.stubGlobal('fetch', fetchMock);
    render(MyArticlesPage);
    expect(await screen.findByRole('alert')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(FIXTURE_PRIVATE.title)).toBeTruthy();
  });

  it('no consulta la API si el usuario no es vendedor activo', () => {
    authMock.setSession({
      state: 'authenticated',
      user: {
        id: 'u-buyer',
        nombreCompleto: 'Solo Comprador',
        status: 'ACTIVA',
        roles: ['COMPRADOR'],
      },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(MyArticlesPage);
    expect(screen.getByText('Acceso restringido')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
