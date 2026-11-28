# Stage 1: Install server/shared workspace dependencies and build/typecheck
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/tsconfig.json ./shared/
COPY server/package.json server/tsconfig.json ./server/
COPY client/package.json ./client/

RUN npm ci --include=dev --workspace=@crimson-holdem/shared --workspace=@crimson-holdem/server

COPY shared/src ./shared/src
COPY server/src ./server/src

RUN npm run build -w @crimson-holdem/shared && npm run build -w @crimson-holdem/server \
  && rm -rf server/src/engine/__tests__ server/src/rooms/__tests__

# Stage 2: Minimal production runtime image for @crimson-holdem/server
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/package.json /app/package-lock.json /app/tsconfig.base.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared ./shared
COPY --from=builder /app/server ./server
COPY --from=builder /app/client/package.json ./client/package.json

# Server listens on process.env.PORT (fallback 3001) at 0.0.0.0 with GET/HEAD /health.
# On Hugging Face Spaces, set PORT=7860 (or app_port: 3001 in Space README metadata).
EXPOSE 3001 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start:server"]
