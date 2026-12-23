# One file, four stages. Compose builds two small images from it: "app" and "proxy".

# 1. Bundle the website's script. Nothing from this stage ships except the finished files.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS build
WORKDIR /src
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts
COPY web ./web
RUN npm run build

# 2. The front door: serves fixed files itself, limits visitors, passes the rest to the app.
FROM nginx/nginx-unprivileged:1.30.9-alpine AS proxy
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /src/web/public /site
HEALTHCHECK --interval=30s --timeout=4s CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]

# 3. The app's packages, fetched on this machine but for the server's processor (an Apple Mac can build for an Intel server).
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS packages
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN case "$TARGETARCH" in amd64) CPU=x64 ;; *) CPU="$TARGETARCH" ;; esac; \
  npm ci --omit=dev --ignore-scripts --os=linux --cpu="$CPU" --libc=glibc && mkdir /data

# 4. The app.
FROM node:24-trixie-slim AS app
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data
WORKDIR /app
COPY package.json ./
COPY --from=packages /app/node_modules ./node_modules
COPY --from=packages --chown=node:node /data /data
COPY db ./db
COPY server ./server
COPY web/index.html web/privacy.html ./web/
COPY --from=build /src/web/public ./web/public
USER node
EXPOSE 3000 3001
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/index.js"]
