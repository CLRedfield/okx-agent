# Dockerfile — build GovDigest's HTTP service into a deployable image.
# This is the ONLY layer that can charge on okx.ai (x402 is HTTP-native), so
# THIS is what you host and list. It runs src/server.js and reads all config
# from environment variables (see .env.example).
#
#   docker build -t govdigest .
#   docker run -p 8787:8787 --env-file .env govdigest
#   curl http://localhost:8787/health        # -> {"ok":true}
#
# Platforms that read this Dockerfile automatically: Railway, Render, Fly.io,
# Google Cloud Run, or any VPS with Docker. Put the .env.example vars into the
# platform's secret/env settings — NEVER bake real secrets into the image.

FROM node:20-slim

WORKDIR /app

# Install runtime deps from the committed lockfile (reproducible, cache-friendly).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# App source only (server.js pulls in x402.js + govdigest.js).
COPY src ./src

ENV NODE_ENV=production
ENV PORT=8787
EXPOSE 8787

# Liveness check against the free /health route (Node 20 has global fetch).
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
