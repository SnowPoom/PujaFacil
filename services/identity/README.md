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
| `IDENTITY_ACCESS_JWKS_FILE` | JWKS local con las claves públicas RS256 de Identity. El perfil revalida el SID en PostgreSQL. La emisión de JWT corresponde a la jornada de autenticación. |
| `IDENTITY_DEMO_PASSWORD_FILE` | Archivo con la contraseña ficticia para la semilla opcional. |
| `IDENTITY_DEMO_MFA_FILE` | JSON con secretos Base32 de 32 caracteres para `admin`, `auditor`, `verificador` y `verificador2`, cada uno distinto. |

Monta los secretos como archivos de solo lectura, accesibles únicamente al usuario del servicio. Para rotar el cifrado, añade la nueva clave, cambia `activeKeyId` y reinicia Identity conservando las claves antiguas mientras existan datos cifrados con ellas. Conserva `TLS_DIRECTORY=/tls` y la CA de J1. Si habilitas `DEMO_SEED`, el migrador también necesita las claves, credenciales ficticias y acceso de escritura al mismo volumen privado de Identity.

## Registro, perfil y archivos

- `POST /api/identity/auth/register` recibe el documento `identidad`, los roles comerciales como arreglo JSON y los términos vigentes. Un registro repetido con el mismo correo devuelve conflicto y conserva una sola cuenta.
- `GET /api/identity/me` y `PATCH /api/identity/me` exigen la sesión vigente del titular. El PATCH JSON actualiza el contacto. Si el correo ya está verificado, el cambio de contacto requiere confirmación. El PATCH multipart sustituye el documento, crea una versión nueva, devuelve la cuenta a revisión e invalida sus sesiones dentro de la misma transacción.
- El escáner recibe el contenido por socket local con el protocolo INSTREAM de ClamAV. Los PDF se analizan y se rechazan si contienen funciones interactivas o adjuntos. Las imágenes se recodifican. Ningún nombre de archivo del cliente se guarda en PostgreSQL. [Protocolo ClamD](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
- Para conciliar el volumen privado, ejecuta el comando de mantenimiento desde la raíz con la configuración del servicio. Elimina archivos cifrados huérfanos tras una hora de gracia y marca documentos faltantes. Si ClamAV está disponible, verifica el cifrado y la huella de los documentos en cuarentena antes de volver a escanearlos. Las cuentas siguen pendientes de la decisión de revisión.

```powershell
npm.cmd exec --workspace=@pf/identity -- tsx --env-file-if-exists=../../.env prisma/reconcile-documents.ts
```

Las contraseñas usan scrypt asíncrono con `N=32768, r=8, p=3`, sal aleatoria de 16 bytes y clave derivada de 32 bytes. En cinco derivaciones secuenciales en el contenedor local del 30/12, la mediana fue 166 ms, con un intervalo de 154 a 171 ms. El registro verifica entre 15 y 64 caracteres Unicode y descarta contraseñas comunes o repetitivas. La semilla usa los IDs compartidos de J0, crea sus propias fichas sintéticas y deja intactas las cuentas que ya existen.

La validación compartida de archivos importa `sharp@0.35.6` y `pdf-lib@1.17.1` desde `@pf/server`. El lockfile declara para ese workspace las versiones que ya estaban fijadas.
