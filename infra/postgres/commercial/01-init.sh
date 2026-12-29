#!/bin/sh
# Roles de la BD de commercial. PostgreSQL lo ejecuta al crear el volumen; repetirlo no altera los datos.
set -eu
. /pf/roles.sh

create_role pf_commercial_migrator MIGRATOR_PASSWORD
create_role pf_commercial_app APP_PASSWORD
own_schema pf_commercial_migrator
grant_tables pf_commercial_migrator pf_commercial_app 'SELECT, INSERT, UPDATE, DELETE'
grant_sequences pf_commercial_migrator pf_commercial_app
echo "Base pf_commercial: roles listos"
