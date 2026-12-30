#!/bin/sh
# Roles de la BD de identity. PostgreSQL lo ejecuta al crear el volumen; repetirlo no altera los datos.
set -eu
. /pf/roles.sh

create_role pf_identity_migrator MIGRATOR_PASSWORD
create_role pf_identity_app APP_PASSWORD
own_schema pf_identity_migrator
grant_tables pf_identity_migrator pf_identity_app 'SELECT, INSERT, UPDATE, DELETE'
grant_sequences pf_identity_migrator pf_identity_app
echo "Base pf_identity: roles listos"
