# syntax=docker/dockerfile:1
#
# Production image for the personal dashboard (Next.js 16, standalone output).
#
#   docker build \
#     --build-arg OWNER_NAME="Alex Morgan" \
#     -t personal-dashboard .
#   docker run -p 3000:3000 \
#     -e N8N_BASE_URL=https://n8n.example.com/webhook \
#     -e DASHBOARD_API_KEY=... \
#     -e MCP_API_KEY=... \
#     -e DASHBOARD_UNLOCK_PASSWORD=... \
#     personal-dashboard
#
# BUILD-TIME (build args): the owner's name and the optional Twenty link are inlined into the
# client bundle by Next, so changing them means rebuilding the image.
#   OWNER_NAME, PRODUCT_NAME, NEXT_PUBLIC_TWENTY_URL
#
# RUNTIME (environment): read by the server proxy on every request. Never baked into the image.
#   N8N_BASE_URL, DASHBOARD_API_KEY
#   MCP_API_KEY          optional; /api/mcp (Claude's read-only connector) stays closed without it
#   DASHBOARD_UNLOCK_PASSWORD  optional, exactly 8 characters; unlocking after an emergency lock stays closed without it
#   WAHA_*               optional; WhatsApp (read-only, not switched on in the UI yet)

ARG NODE_VERSION=24

# ── Base: Node + pnpm (the version comes from package.json's "packageManager") ──
FROM node:${NODE_VERSION}-alpine AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

# ── deps: install from the lockfile. Cached until package.json or the lockfile change. ──
FROM base AS deps
# husky's `prepare` script needs a git checkout; skip it in the container.
ENV HUSKY=0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ── builder: next build, as a standalone server ──
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG OWNER_NAME
ARG PRODUCT_NAME
ARG NEXT_PUBLIC_TWENTY_URL
ENV OWNER_NAME=$OWNER_NAME \
    PRODUCT_NAME=$PRODUCT_NAME \
    NEXT_PUBLIC_TWENTY_URL=$NEXT_PUBLIC_TWENTY_URL \
    NEXT_OUTPUT=standalone

# Downloads and self-hosts the Google fonts, so the build needs internet access.
RUN pnpm build

# ── runner: only what's needed to serve ──
FROM node:${NODE_VERSION}-alpine AS runner
WORKDIR /app

# HOSTNAME=0.0.0.0: Docker sets HOSTNAME to the container id, which would make Next bind to that name only.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

# The home page is a static shell, so this only proves the server is up (not that n8n is reachable).
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/" || exit 1

CMD ["node", "server.js"]
