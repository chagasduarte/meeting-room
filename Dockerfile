# Imagem única: backend (Node) servindo o front React já buildado.
# Contexto de build: raiz deste repositório.

# 1) Engine (biblioteca Phaser, embutida no front pelo Vite)
FROM node:22-alpine AS engine
WORKDIR /app/engine
COPY engine/package*.json ./
RUN npm ci
COPY engine/ ./
RUN npm run build

# 2) Front: depende de file:../engine
FROM node:22-alpine AS web
WORKDIR /app/web
COPY --from=engine /app/engine /app/engine
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
# Vazio = o front fala com a mesma origem em que é servido
ARG VITE_SOCKET_URL=
# URL pública do LiveKit (não é segredo); troque com --build-arg se mudar de projeto
ARG VITE_LIVEKIT_URL=wss://shroom-kt2956hu.livekit.cloud
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL VITE_LIVEKIT_URL=$VITE_LIVEKIT_URL
RUN npm run build

# 3) Backend
FROM node:22-alpine AS server
WORKDIR /app
COPY server/package*.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build

# Imagem final
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=server /app/dist ./dist
COPY --from=web /app/web/dist ./public
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
USER node
CMD ["node", "dist/server.js"]
