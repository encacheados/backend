# --- Etapa de build ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# prisma.config.ts exige DIRECT_URL, pero generate no se conecta a la base.
RUN DIRECT_URL=postgresql://build:build@localhost:5432/build npx prisma generate --no-hints
RUN npm run build && npm prune --omit=dev

# --- Imagen final ---
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Seed para correr como Cloud Run Job (node dist-seed/prisma/seed.js); la API no la usa.
COPY --from=build /app/dist-seed ./dist-seed
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
