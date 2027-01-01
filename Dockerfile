FROM node:22-bookworm-slim AS build
WORKDIR /opt/lucid
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm test && npm prune --omit=dev
FROM node:22-bookworm-slim
WORKDIR /opt/lucid
COPY --from=build /opt/lucid/node_modules node_modules
COPY --from=build /opt/lucid/dist dist
COPY --from=build /opt/lucid/public public
COPY data data
COPY ops/schema.sql ops/upgrade.sql ops/
RUN mkdir -p exports local && chown node:node exports local
ENV DB_FILE=/opt/lucid/local/lucid.sqlite
ENV HOST=0.0.0.0
USER node
EXPOSE 3000
CMD ["node","dist/main.js"]
