# Build from the repository root: docker build -f Client/Dockerfile .
FROM node:24-alpine
WORKDIR /app/Client
ENV NEXT_TELEMETRY_DISABLED=1
COPY Client/package*.json ./
RUN npm ci
COPY Client ./
COPY shared ../shared
# Baked into the JS and the CSP at build time
ARG NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
