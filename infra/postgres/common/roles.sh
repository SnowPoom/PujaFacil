# Funciones compartidas por los scripts de creación de cada base. Se cargan con `.`; no se ejecutan solas.
# Las contraseñas llegan por el entorno y psql las lee con \getenv, sin exponerlas como argumentos.

run_sql() { psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" "$@"; }

# create_role <rol> <variable con la contraseña>
create_role() {
  eval "value=\${$2:-}"
  case "$value" in
    '' | CAMBIAR*) echo "Falta definir $2" >&2; exit 1 ;;
  esac
  run_sql -v role="$1" <<SQL
\getenv password $2
SELECT format('CREATE ROLE %I', :'role') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'role') \gexec
ALTER ROLE :"role" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'password';
SQL
}

# own_schema <migrador>: solo el migrador puede crear o modificar tablas.
own_schema() {
  run_sql -v migrator="$1" -v database="$POSTGRES_DB" <<'SQL'
REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE :"database" TO :"migrator";
ALTER SCHEMA public OWNER TO :"migrator";
SQL
}

# grant_tables <migrador> <rol> <privilegios>: se aplica a las tablas actuales y a las que cree el migrador.
grant_tables() {
  run_sql -v migrator="$1" -v role="$2" -v database="$POSTGRES_DB" <<SQL
GRANT CONNECT ON DATABASE :"database" TO :"role";
GRANT USAGE ON SCHEMA public TO :"role";
GRANT $3 ON ALL TABLES IN SCHEMA public TO :"role";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA public GRANT $3 ON TABLES TO :"role";
SQL
}

# grant_sequences <migrador> <rol>
grant_sequences() {
  run_sql -v migrator="$1" -v role="$2" <<'SQL'
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO :"role";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA public GRANT USAGE ON SEQUENCES TO :"role";
SQL
}
