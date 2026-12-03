# Pinned by digest so the scanned and the published build resolve the same
# base; Dependabot's docker updates move the digest.
FROM node:24-alpine@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c AS base
# Alpine publishes package fixes before the Node image is rebuilt. The release
# Trivy gate failed on busybox/ssl_client (CVE-2026-140044) and libssl3/
# libcrypto3 (CVE-2026-107494, CVE-2026-124709) on 2026-12-03, so upgrade
# those packages here. Every stage, the runner included, builds from this one.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client libssl3 libcrypto3
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run db:generate && npm run build

FROM base AS runner
# The runtime is `node server.js` and never calls a package manager. The base
# image ships npm, npx, corepack and yarn, and their bundled dependencies are
# where the image's vulnerability findings came from (Trivy, 2026-11-08), so
# drop them here. The dependencies and builder stages still have npm. Kept
# before ARG GIT_SHA so this layer stays cached across releases.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-v*
# The commit this image was built from, so /api/health can say which build is
# serving. Not a secret: it is the same SHA that names the image tag.
ARG GIT_SHA
ENV GIT_SHA=$GIT_SHA
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]
