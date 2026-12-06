# The Bun API (server/api.ts) for Cloudflare Containers. Build from the repository root:
#   docker build -f server/hosted/Dockerfile .
FROM --platform=linux/amd64 oven/bun:1.4.5-slim

WORKDIR /app
# Only what the API imports, at the versions in the root package.json. The app's own dependencies are Expo and React Native.
RUN bun init -y >/dev/null && bun add --exact @supabase/supabase-js@2.120.0 openai@7.71.0 zod@4.6.7 hash-wasm@4.13.0
# Owned by the user the API runs as, so a checkout's file modes (an owner-only umask) can't lock it out of its own code.
COPY --chown=bun:bun server ./server
COPY --chown=bun:bun src/api ./src/api
COPY --chown=bun:bun web/lib ./web/lib
ENV STANCONNECT_API_HOST=0.0.0.0 STANCONNECT_API_PORT=8080
USER bun
EXPOSE 8080
CMD ["bun", "server/api.ts"]
