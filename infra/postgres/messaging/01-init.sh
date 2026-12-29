#!/bin/sh
# Roles de la BD de messaging. PostgreSQL lo ejecuta al crear el volumen; repetirlo no altera los datos.
set -eu
. /pf/roles.sh

create_role pf_messaging_migrator MIGRATOR_PASSWORD
create_role pf_messaging_app APP_PASSWORD
own_schema pf_messaging_migrator
grant_tables pf_messaging_migrator pf_messaging_app 'SELECT, INSERT, UPDATE, DELETE'
grant_sequences pf_messaging_migrator pf_messaging_app
echo "Base pf_messaging: roles listos"
