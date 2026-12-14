FROM node:24-alpine AS api
WORKDIR /app
COPY server/api.mjs ./
RUN mkdir /data && chown node:node /data
USER node
CMD ["node", "api.mjs"]

FROM caddy:2-alpine AS web

COPY docker/Caddyfile /etc/caddy/Caddyfile
WORKDIR /srv/c8bit
COPY index.html favicon.ico favicon.svg robots.txt sitemap.xml site.webmanifest ./
COPY src/ ./src/
COPY icons/ ./icons/
COPY images/ ./images/
COPY sw.js offline.js ./

RUN caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
