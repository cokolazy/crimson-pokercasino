FROM node:22-alpine

WORKDIR /app

# Copy workspace manifests first for deterministic dependency caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/tsconfig.json ./shared/
COPY server/package.json server/tsconfig.json ./server/
COPY client/package.json ./client/

RUN npm ci --include=dev --workspace=@crimson-holdem/shared --workspace=@crimson-holdem/server

# Copy backend and shared TypeScript sources
COPY shared/src ./shared/src
COPY server/src ./server/src

RUN npm run build -w @crimson-holdem/shared && npm run build -w @crimson-holdem/server

# Default port 7860 matches Hugging Face Spaces Docker out-of-the-box;
# Koyeb, Railway, Render, and local Docker override PORT automatically via env var.
ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 7860) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start", "-w", "@crimson-holdem/server"]
