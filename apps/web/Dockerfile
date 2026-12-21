# syntax=docker/dockerfile:1
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# --- development / test image ---------------------------------------------------------
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS dev
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# --- production build -------------------------------------------------------------------
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
ARG SITE_URL=http://localhost:3000
ARG PUBLIC_CONTACT_EMAIL=
ARG PUBLIC_CONTACT_PHONE=
ARG PUBLIC_CONTACT_DOMAIN=
ARG TURNSTILE_ENABLED=
ENV TURNSTILE_ENABLED=$TURNSTILE_ENABLED
ENV SITE_URL=$SITE_URL PUBLIC_CONTACT_EMAIL=$PUBLIC_CONTACT_EMAIL PUBLIC_CONTACT_PHONE=$PUBLIC_CONTACT_PHONE PUBLIC_CONTACT_DOMAIN=$PUBLIC_CONTACT_DOMAIN
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- runtime image (standalone output, non-root) ----------------------------------------
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS runner
WORKDIR /app
ARG SITE_URL=http://localhost:3000
ARG PUBLIC_CONTACT_EMAIL=
ARG PUBLIC_CONTACT_PHONE=
ARG PUBLIC_CONTACT_DOMAIN=
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 \
    SITE_URL=$SITE_URL PUBLIC_CONTACT_EMAIL=$PUBLIC_CONTACT_EMAIL PUBLIC_CONTACT_PHONE=$PUBLIC_CONTACT_PHONE PUBLIC_CONTACT_DOMAIN=$PUBLIC_CONTACT_DOMAIN
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
