#!/bin/sh
# Emite la CA de desarrollo y un certificado por componente. Se ejecuta en el contenedor init-certs.
# Las claves solo existen en volúmenes de Docker: nunca se escriben en el repositorio.
# Es idempotente: conserva los certificados vigentes y renueva los que caducan en menos de 30 días.
set -eu
umask 077

CA_DIR=/ca
OUT_DIR=/out
CA_DAYS=825
LEAF_DAYS=397
RENEW_SECONDS=2592000

if ! openssl x509 -checkend "$RENEW_SECONDS" -noout -in "$CA_DIR/ca.crt" >/dev/null 2>&1; then
  echo "Creando CA de desarrollo"
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$CA_DIR/ca.key"
  openssl req -x509 -new -key "$CA_DIR/ca.key" -sha256 -days "$CA_DAYS" -out "$CA_DIR/ca.crt" \
    -subj "/O=PujaFacil desarrollo/CN=PujaFacil CA local" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign"
fi

# emit <directorio> <archivo> <CN> <uid:gid> <SAN>
emit() {
  dir="$OUT_DIR/$1"; file="$2"; cn="$3"; owner="$4"; san="$5"
  if ! { openssl verify -CAfile "$CA_DIR/ca.crt" "$dir/$file.crt" &&
    openssl x509 -checkend "$RENEW_SECONDS" -noout -in "$dir/$file.crt" &&
    [ "$(cat "$dir/$file.san")" = "$san" ]; } >/dev/null 2>&1; then
    echo "Emitiendo $1/$file"
    openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$dir/$file.key"
    openssl req -new -key "$dir/$file.key" -subj "/O=PujaFacil desarrollo/CN=$cn" -out /tmp/leaf.csr
    printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth,clientAuth\nsubjectAltName=%s\n' "$san" >/tmp/leaf.ext
    openssl x509 -req -in /tmp/leaf.csr -CA "$CA_DIR/ca.crt" -CAkey "$CA_DIR/ca.key" -CAcreateserial \
      -sha256 -days "$LEAF_DAYS" -extfile /tmp/leaf.ext -out "$dir/$file.crt" 2>/dev/null
    printf '%s' "$san" >"$dir/$file.san"
  fi
  cp "$CA_DIR/ca.crt" "$dir/ca.crt"
  chown -R "$owner" "$dir"
  chmod 755 "$dir"
  chmod 444 "$dir/ca.crt" "$dir/$file.crt"
  chmod 400 "$dir/$file.key"
}

# internal <nombre DNS> <uid:gid>: el CN identifica al componente en el TLS mutuo.
internal() { emit "$1" tls "$1" "$2" "DNS:$1,DNS:localhost"; }

NODE=1000:1000
POSTGRES=70:70
for service in identity commercial messaging audit; do
  internal "$service" "$NODE"
  internal "db-$service" "$POSTGRES"
done
internal db-keycloak "$POSTGRES"
internal keycloak 1000:0
internal rabbitmq 100:101
internal web 101:101
internal gateway 0:0
# Certificado que ve el navegador; en la nube lo reemplaza uno emitido por ACME.
emit gateway public "$PUBLIC_HOST" 0:0 "DNS:$PUBLIC_HOST,DNS:localhost,IP:127.0.0.1"

# Solo la CA pública, para migradores y clientes que no presentan certificado.
cp "$CA_DIR/ca.crt" "$OUT_DIR/trust/ca.crt"
chmod 755 "$OUT_DIR/trust"
chmod 444 "$OUT_DIR/trust/ca.crt"
echo "Certificados listos"
