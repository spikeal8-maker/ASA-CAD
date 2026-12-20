# syntax=docker/dockerfile:1.7

ARG NODE_IMAGE=node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
ARG CADDY_IMAGE=caddy:2.10.2-alpine

FROM ${NODE_IMAGE} AS build
WORKDIR /workspace
RUN node --version && npm --version

# Keep the pinned Toubkal toolchain/dependencies vendored in one place. The
# product build resolves Rspack, Three and OpenCascade from this installation.
COPY vendor/toubkal/package.json vendor/toubkal/package-lock.json ./vendor/toubkal/
RUN npm --prefix vendor/toubkal ci

# ASA runtime still reuses isolated vendor CAD services (StableRef/OccConverter),
# but the shipped application entry is src/web — not the Toubkal product UI.
COPY vendor/toubkal/ ./vendor/toubkal/
COPY package.json tsconfig.json ./
COPY build/ ./build/
COPY src/ ./src/
COPY spec/ ./spec/

RUN npm run build:asa

# Source HTML is standalone-rooted with <base href="/">. Production mounts the
# exact same artifact below /cad/*, so replace only the deployment base instead
# of rewriting application/runtime URLs.
RUN node -e "const fs=require('node:fs'); const p='dist/asa/index.html'; const s=fs.readFileSync(p,'utf8'); const re=/<base\s+href=[\"']\/[\"']\s*\/?\s*>/i; if(!re.test(s)) throw new Error('standalone base href missing'); fs.writeFileSync(p,s.replace(re,'<base href=\"/cad/\">'));"

FROM ${CADDY_IMAGE} AS runtime
ENV XDG_CONFIG_HOME=/tmp/caddy-config
ENV XDG_DATA_HOME=/tmp/caddy-data
RUN setcap -r /usr/bin/caddy

COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /workspace/dist/asa /srv
COPY release/manifest.json /srv/asa-cad-release.json

USER 65534:65534
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=6 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health/live"]
