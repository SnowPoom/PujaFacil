# @pf/server

Infraestructura común de los cuatro servicios. Cada propietario la **usa**; no necesita modificarla.

| Módulo | Ofrece |
|---|---|
| `config` | `loadServiceConfig(servicio)`: variables con prefijo y canales seguros obligatorios en producción |
| `app` | `createServiceApp(config)`: correlación, errores, salud, métricas y control de pares internos |
| `errors` | `HttpError`, `success`, `failure`, `safeError` |
| `outbox` | `appendEvent`, `appendAuditEvent`, `claimEvent`, `startOutboxPublisher` |
| `broker` | `Broker`, `PermanentEventError` |
| `tls` | Opciones de servidor y cliente con TLS mutuo |
| `security/` | Pendiente: Christian, C0 |

## Emitir un evento

En la **misma transacción** que el cambio. Si falla cualquiera de los dos, no queda ninguno:

```ts
await database.$transaction(async (tx) => {
  const article = await tx.article.update({ /* … */ });
  await appendEvent(tx, {
    type: 'commercial.article.reviewed',
    source: 'commercial',
    aggregateId: article.id,
    aggregateVersion: article.version,
    correlationId: request.id,
    payload: { userId: article.ownerId, articleId: article.id, status: article.status },
  });
  await appendAuditEvent(tx, {
    source: 'commercial',
    actorId: actor.userId,
    action: 'REVIEW_DECISION',
    resourceType: 'article',
    resourceId: article.id,
    result: 'EXITO',
    correlationId: request.id,
  });
});
```

El payload se valida antes de escribir: un campo ajeno al contrato revierte la transacción. No llames al broker desde el dominio; `startService` publica el outbox en segundo plano, marca `publishedAt` tras la confirmación y reintenta con espera creciente (máximo 60 s) sin descartar eventos.

## Consumir eventos

La entrega es «al menos una vez» y puede llegar desordenada tras un reintento: deduplica con `claimEvent` y compara `aggregateVersion`. Registra el consumidor antes de `startService`:

```ts
broker?.consume('messaging.events', async (event) => {
  await database.$transaction(async (tx) => {
    if (!(await claimEvent(tx, event.eventId))) return;
    // Persistir el efecto. El ACK se envía cuando esta función termina.
  });
});
```

Un error se reintenta cada 10 s hasta 8 veces y después pasa a la DLQ. Lanza `PermanentEventError('CODIGO')` si reintentar no sirve. El broker verifica el usuario que publicó cada mensaje y el consumidor rechaza los que no correspondan a `source`.

## Rutas y dependencias

```ts
app.pf.addReadinessCheck('storage', async () => { /* lanzar si no está disponible */ });
throw new HttpError(409, 'VERSION_CONFLICT', 'El artículo cambió. Vuelve a cargarlo.');
```

Los logs llevan `correlationId`, `service`, `route`, `status` y `durationMs`. No registres cuerpos, cabeceras ni `error.message` de Prisma: usa `safeError(error)`.
