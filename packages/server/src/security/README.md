# Autorización compartida

Importa `registerSecurity`, `requireActor`, `optionalActor` y `serviceClient` de `@pf/server/security/index` con el patrón de exportación existente del paquete.

- Registra `registerSecurity(app)` en Commercial o Messaging antes de añadir rutas protegidas. Cada instancia conserva un caché JWKS corto. El guard revalida el SID y la versión con Identity una vez por solicitud.
- En Identity pasa `{ jwtKey, authorize }` a `registerSecurity`. Resuelve el JWKS y la sesión con los componentes locales. `authorize` devuelve `null` para un SID inválido o revocado. Una sesión válida de una cuenta pendiente devuelve `active: false` y `status: 'PENDIENTE'`. Los endpoints de perfil pueden permitirla con `{ active: false }`.
- `optionalActor` permite el acceso anónimo cuando falta el encabezado. Un encabezado presente debe validarse. El JWT y la revalidación aceptan `COMPRADOR` y `VENDEDOR` juntos. Cada rol de personal es exclusivo. En rutas privadas, pasa a `requireActor` los roles admitidos y `privileged: true` cuando se exija MFA. Identity acredita la contraseña y el segundo factor mediante `pwd` y `mfa` en `amr`.
- `serviceClient(target, app.pf.config)` usa la identidad y la CA de J1. Los destinos se pueden configurar con variables como `IDENTITY_INTERNAL_URL`. El cliente exige HTTPS cuando se configura mTLS y limita el HTTP de desarrollo al loopback.
- C2 publica el conjunto estándar de claves públicas `{ keys: [...] }` en `GET /internal/jwks` y la revalidación JSON en `POST /internal/authorize`. Ambos quedan en la red interna. Para que Audit utilice el guard en su hito, el responsable de J1 debe añadir a su servicio esos dos permisos precisos en Identity. La lista actual permite Commercial y Messaging.
