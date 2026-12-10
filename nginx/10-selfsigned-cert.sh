#!/bin/sh
set -eu

CERT_DIR="/etc/nginx/certs"
CERT_FILE="${CERT_DIR}/server.crt"
KEY_FILE="${CERT_DIR}/server.key"
HOST_ADDR="${HOST_PUBLIC_ADDRESS:-localhost}"

mkdir -p "${CERT_DIR}"

if [ ! -f "${CERT_FILE}" ] || [ ! -f "${KEY_FILE}" ]; then
  echo "[Gateway] Generating self-signed TLS certificate (SAN: localhost, 127.0.0.1, ${HOST_ADDR})..."
  SAN="DNS:localhost,IP:127.0.0.1"
  case "${HOST_ADDR}" in
    localhost|127.0.0.1|"") ;;
    *[!0-9.]*) SAN="${SAN},DNS:${HOST_ADDR}" ;;
    *) SAN="${SAN},IP:${HOST_ADDR}" ;;
  esac

  openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
    -keyout "${KEY_FILE}" \
    -out "${CERT_FILE}" \
    -subj "/CN=${HOST_ADDR}/O=LabWorkstation" \
    -addext "subjectAltName=${SAN}" >/dev/null 2>&1
  chmod 600 "${KEY_FILE}"
fi
