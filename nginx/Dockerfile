FROM nginx:1.27-alpine

RUN apk add --no-cache openssl && mkdir -p /etc/nginx/certs

COPY 10-selfsigned-cert.sh /docker-entrypoint.d/10-selfsigned-cert.sh
RUN chmod +x /docker-entrypoint.d/10-selfsigned-cert.sh
