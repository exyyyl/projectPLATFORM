FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci

# Development
FROM dependencies AS dev
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev:watch"]

# Build
FROM dependencies AS build
COPY . .
RUN npm run build

FROM build AS runtime-deps
RUN npm prune --omit=dev --ignore-scripts

# Production
FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
EXPOSE 3000
USER node
CMD ["node", "dist/main.js"]
