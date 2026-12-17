# Build from the repository root: docker build -f Server/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /app/Server
COPY Server/package*.json ./
RUN npm ci
COPY Server/tsconfig*.json ./
COPY Server/src ./src
COPY shared ../shared
RUN npm run build

FROM node:24-alpine
WORKDIR /app/Server
ENV NODE_ENV=production
COPY Server/package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/Server/dist ./dist
EXPOSE 8000
CMD ["node", "dist/Server/src/index.js"]
