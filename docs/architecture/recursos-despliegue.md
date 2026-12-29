# Recursos de despliegue

Definidos en J0 (29/12/2026) para J5–J7. **No se ha contratado ni creado ningún servicio de pago.**

| Recurso | Definición | Estado |
|---|---|---|
| Clúster | DigitalOcean Kubernetes (DOKS); pruebas previas en kind | Requiere cuenta y presupuesto autorizados por el equipo |
| Manifiestos | `infra/k8s/base` y `overlays/{kind,doks}` | J5; hoy solo existe la plantilla de Secrets |
| Dominio y certificado | Nombre DNS real con certificado ACME | Por definir |
| Registry | GitHub Container Registry (`ghcr.io`), imágenes identificadas por SHA | Por habilitar en el repositorio |
| Entorno de Actions | Entorno protegido para credenciales de despliegue | Por crear en GitHub |
| Límite de costo | A acordar antes de crear recursos | Pendiente |
| Redis / Kafka | No se utilizan | Decisión del contrato |
| Kushki (sandbox) | Credenciales de prueba para K4 | Por solicitar; se comparten por canal privado |
| Brevo | Clave de prueba y remitente verificado para K5 | Por solicitar; se comparten por canal privado |
