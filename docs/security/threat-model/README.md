# Modelado de amenazas: diagramas de flujo de datos

DFD del 2B y su inventario. Las tablas STRIDE usan los IDs de estos archivos. El diseño parte de los contratos y se contrasta con la implementación final en J8.

| Nivel | Alcance | Editable | Exportaciones |
|---|---|---|---|
| L0 | Actores, gateway, servicios, almacenes, broker y proveedores | [L0.drawio](L0.drawio) | [PNG](L0.png), [SVG](L0.svg) |
| L1-A | Registro, activación, sesión, recuperación, roles y privacidad | [L1-A-identity.drawio](L1-A-identity.drawio) | [PNG](L1-A-identity.png), [SVG](L1-A-identity.svg) |
| L1-B | Puja firmada, alias, difusión, cierre y adjudicación | [L1-B-bids.drawio](L1-B-bids.drawio) | [PNG](L1-B-bids.png), [SVG](L1-B-bids.svg) |

## Inventarios

- [`flows.csv`](flows.csv): `level,flowId,source,target,data,trustBoundary,protocol`.
- [`elements.csv`](elements.csv): `level,id,type,description`. El tipo es `entidad externa`, `proceso`, `almacén` o `frontera`.

Ambos están en UTF-8, separados por comas. `sin cruce` en `trustBoundary` indica un flujo dentro del mismo servicio. Cada flujo del diagrama tiene una fila con el mismo origen y destino: si cambia uno, se actualiza el otro.

Algunos flujos no empiezan ni terminan en un proceso propio:

- F-057, F-058, FA49 y FA50 van entre el navegador y el proveedor. Muestran qué datos no reciben los servicios de PujaFácil.
- FA24 es el consumo del broker por Messaging, que en L1-A es una entidad externa. Su proceso se detalla en L1-E.

En L1 se omite el gateway: los flujos con el navegador indican `por el gateway` en `protocol`.

## Identificadores

| Nivel | Entidad | Proceso | Almacén | Flujo | Frontera |
|---|---|---|---|---|---|
| L0 | E-01 | P-I | D-I | F-001 | B-0 |
| L1-A | EA1 | PA1 | DA1 | FA01 | BA1 |
| L1-B | EB1 | PB1 | DB1 | FB01 | BB1 |

Un ID retirado no se asigna a otro elemento. Los de L1 equivalen a los del 1B sin el guion (`P-A1` es `PA1`).

| ID del 1B | En el 2B |
|---|---|
| P-0 | Retirado. Se divide en P-G, P-I, P-C, P-M y P-A; F-001 a F-012 terminan ahora en P-G |
| F-A10 | Retirado. El evento se guarda con FA09 y llega a auditoría por FA20, FA22 y FA51 |
| F-B13 | Retirado. El evento se guarda con FB08 y llega a auditoría por FB29, FB32 y FB34 |
| F-B15 | Retirado. El fallo se guarda con FB24 y sigue el mismo camino |

FA06, FB02, FB03, FB10 a FB12 y PB4 no existían en el 1B y quedan sin usar.

### Niveles pendientes

| Nivel | Alcance | Prefijos reservados |
|---|---|---|
| L1-C | Expediente y verificación | PC / FC |
| L1-D | Pago, entrega y disputa | PD / FD |
| L1-E | Chat, correo, notificaciones y revocación | PE / FE |
| L1-F | Auditoría, no repudio y detección | PF / FF |
| L1-G | Gateway, comunicación entre servicios e infraestructura | PG / FG |

Las entidades, almacenes y fronteras de cada nivel usan la misma letra (`EC1`, `DC1`, `BC1`).

## Amenazas y riesgos del 1B

La amenaza conserva su ID mientras sea la misma. Una distinta recibe el siguiente número libre: T-C-07, T-A-08 o T-B-08. En los IDs de amenaza, `T-C` es el contexto (L0); no corresponde al nivel L1-C.

| Amenaza | Riesgo | Dónde se analiza en el 2B |
|---|---|---|
| T-C-01 Suplantación en las interfaces del contexto | R-01 | L0: P-G, E-07 y fronteras B-0, B-3 y B-4 |
| T-C-02 Alteración de solicitudes y respuestas | R-01, R-03 | L0: flujos que cruzan B-0 a B-4 |
| T-C-03 Repudio de decisiones o consultas | R-04 | L0: P-A, D-A y flujos hacia D-Q |
| T-C-04 Divulgación entre perfiles | R-02 | L0: salidas de P-G, P-I, P-C, P-M y P-A |
| T-C-05 Interrupción o agotamiento de interfaces | R-05 | L0: P-G, D-Q y E-07 a E-09 |
| T-C-06 Cruce indebido de permisos entre perfiles | R-01 | L0: P-I, P-C, P-M y P-A |
| T-A-01 Suplantación de administrador o componente | R-01 | L1-A: PA4, PA6, EA4 y EA5 |
| T-A-02 Alteración del expediente o de los datos de alta | R-01 | L1-A: PA1, PA2, PA3, DA1 y DA2 |
| T-A-03 Repudio de la decisión de activación | R-04 | L1-A: PA4, PA5, PA10 y DA3 |
| T-A-04 Exposición de documentos o datos privados | R-02 | L1-A: DA1, DA2, PA4 y PA9 |
| T-A-05 Saturación del registro o de sus recursos | R-05 | L1-A: PA1, PA2, PA6 y PA7 |
| T-A-06 Obtención de roles o activación indebida | R-01 | L1-A: PA1, PA4 y PA8 |
| T-A-07 Modificación o borrado de evidencia de activación | R-04 | L1-A: PA5, DA3 y DA4 |
| T-B-01 Pujas o eventos atribuidos a una identidad falsa | R-01 | L1-B: PB1, PB2, PB6 y DB4 |
| T-B-02 Manipulación, repetición o carrera entre pujas | R-03 | L1-B: PB2, PB3, PB7 y DB2 |
| T-B-03 Negación del origen o de la recepción de una oferta | R-04 | L1-B: EB1, PB3, PB5 y DB3 |
| T-B-04 Divulgación de identidad o datos mediante pujas y salas | R-02 | L1-B: PB6, PB9 y FB38 |
| T-B-05 Agotamiento por ofertas, conexiones o eventos | R-05 | L1-B: PB1, PB8, PB9 y DB4 |
| T-B-06 Operaciones fuera del rol o de la sala | R-01 | L1-B: PB1 y PB9 |
| T-B-07 Alteración de auditoría o comprobantes de ofertas | R-04 | L1-B: PB5, DB3 y DB4 |

R-01 a R-05 se mantienen como antecedentes, con su valoración original. Este documento no asigna puntuaciones nuevas.
