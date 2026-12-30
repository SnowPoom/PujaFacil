#!/bin/sh
# Roles de la BD de audit. PostgreSQL lo ejecuta al crear el volumen; repetirlo no altera los datos.
# La aplicación solo inserta y el lector solo consulta: ninguno puede modificar ni borrar registros.
# J3 añade, por migración, los permisos acotados que necesite el encadenamiento.
set -eu
. /pf/roles.sh

create_role pf_audit_migrator MIGRATOR_PASSWORD
create_role pf_audit_app APP_PASSWORD
create_role pf_audit_reader READER_PASSWORD
own_schema pf_audit_migrator
grant_tables pf_audit_migrator pf_audit_app 'INSERT'
grant_tables pf_audit_migrator pf_audit_reader 'SELECT'
grant_sequences pf_audit_migrator pf_audit_app
echo "Base pf_audit: roles listos"
