# Identity

El registro multipart crea una cuenta `PENDIENTE` con correo sin verificar. La base guarda el HMAC del correo normalizado para localizar la cuenta y los campos personales cifrados con AES-256-GCM. El documento se cifra antes de escribirlo en el volumen privado. La creación de la cuenta, su documento y los eventos de outbox se confirman en una sola transacción de PostgreSQL.

## Configuración para Jonathan

| Variable | Uso |
|---|---|
| `IDENTITY_KEYRING_FILE` | Ruta de un archivo JSON montado con `activeKeyId` y un mapa `keys` de identificadores a claves hexadecimales de 32 bytes. |
| `IDENTITY_EMAIL_LOOKUP_KEY_FILE` | Ruta a otra clave de 32 bytes en hexadecimal para HMAC. Una rotación de esta clave exige reindexar los correos antes de cambiarla. |
| `IDENTITY_TERMS_VERSION` | Versión vigente exigida por el registro. El valor inicial es `2026-12-30`. |
| `IDENTITY_DOCUMENT_DIRECTORY` | Directorio privado escribible por Identity. En contenedores se usa `/data/private`. |
| `IDENTITY_CLAMAV_SOCKET` | Socket local de ClamAV. Concede acceso al servicio y configura el tamaño de stream para aceptar 20 MiB. Un escáner ausente o sin respuesta mantiene el documento en cuarentena. |
| `IDENTITY_ACCESS_JWKS_FILE` | Ruta de un JSON con las claves públicas RSA de verificación RS256 y sus `kid`. El perfil revalida el SID en PostgreSQL. |
| `IDENTITY_DEMO_PASSWORD_FILE` | Archivo con la contraseña ficticia para la semilla opcional. |
| `IDENTITY_DEMO_MFA_FILE` | JSON con secretos Base32 de 32 caracteres para `admin`, `auditor`, `verificador` y `verificador2`, cada uno distinto. |

Monta el keyring, la clave HMAC independiente y el JWKS como archivos de solo lectura, accesibles al usuario de Identity. Monta un volumen privado escribible en `/data/private`, con el directorio accesible solo a los procesos autorizados y sin exponerlo al gateway. Para rotar el cifrado, añade la nueva clave, cambia `activeKeyId` y reinicia Identity conservando las claves antiguas mientras existan datos cifrados con ellas. Conserva `TLS_DIRECTORY=/tls` y la CA de J1.

`/health` comprueba que el proceso responde. `/ready` exige PostgreSQL, keyring y HMAC válidos, un JWKS público válido y escritura en el directorio privado. En C1 se puede montar un JWKS público ficticio para probar el perfil con sesiones de prueba. La emisión, firma y publicación del JWKS por Identity, MFA y Keycloak corresponden a C2. RabbitMQ degradado permite conservar eventos en el outbox y ClamAV ausente o no disponible mantiene los documentos en cuarentena.

El migrador solo necesita los secretos de Identity y el volumen de documentos cuando se ejecuta la semilla opcional. Con `DEMO_SEED` habilitado, monta también la contraseña ficticia y el JSON de MFA para el usuario del migrador. Ejecuta la semilla con los permisos de la base Identity y acceso de escritura al mismo volumen privado que usa el servicio. Las migraciones por sí solas solo necesitan PostgreSQL y su configuración TLS.

## Registro, perfil y archivos

- `POST /api/identity/auth/register` recibe el documento `identidad`, los roles comerciales como arreglo JSON y los términos vigentes. Un registro repetido con el mismo correo devuelve conflicto y conserva una sola cuenta.
- `GET /api/identity/me` y `PATCH /api/identity/me` exigen la sesión vigente del titular. El PATCH JSON actualiza el contacto. Si el correo ya está verificado, el cambio de contacto requiere confirmación. El PATCH multipart sustituye el documento, crea una versión nueva, devuelve la cuenta a revisión e invalida sus sesiones dentro de la misma transacción.
- El escáner recibe el contenido por socket local con el protocolo INSTREAM de ClamAV. Los PDF se analizan y se rechazan si contienen funciones interactivas o adjuntos. Las imágenes se recodifican. Ningún nombre de archivo del cliente se guarda en PostgreSQL. [Protocolo ClamD](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
- Cada documento registrado o sustituido guarda `FILE_UPLOADED` en la transacción de la cuenta, incluso si queda en cuarentena. Los rechazos de contenido, tamaño o antimalware guardan `FILE_REJECTED` en el outbox sin conservar los bytes de la carga rechazada. Los eventos usan identificadores internos y códigos de motivo.
- Para conciliar el volumen privado, ejecuta el comando de mantenimiento desde la raíz con la configuración del servicio. Elimina archivos cifrados huérfanos tras una hora de gracia. Verifica la integridad incluso sin ClamAV y registra `TAMPER` para los documentos faltantes o alterados. Con ClamAV disponible también revisa la cuarentena y registra `FILE_REJECTED` si cambia a rechazado. La promoción de un documento ya cargado conserva su evidencia original. Las cuentas siguen pendientes de la decisión de revisión.

```powershell
npm.cmd exec --workspace=@pf/identity -- tsx --env-file-if-exists=../../.env prisma/reconcile-documents.ts
```

Las contraseñas usan scrypt asíncrono con `N=32768, r=8, p=3`, sal aleatoria de 16 bytes y clave derivada de 32 bytes. En cinco derivaciones secuenciales en el contenedor local del 30/12, la mediana fue 166 ms, con un intervalo de 154 a 171 ms. El registro verifica entre 15 y 64 caracteres Unicode y descarta contraseñas comunes o repetitivas. La semilla usa los IDs compartidos de J0, crea sus propias fichas sintéticas y deja intactas las cuentas que ya existen.

La validación compartida importa `sharp@0.35.6` en `@pf/server` para decodificar y recodificar imágenes, y `pdf-lib@1.17.1` para inspeccionar la estructura del PDF y rechazar contenido activo o adjunto. Jonathan debe validar en la revisión de dependencias que el manifiesto de ese workspace y su entrada en el lockfile declaren ambas versiones ya fijadas, además de comprobar la instalación reproducible y el binario nativo de `sharp` en la imagen Linux.
