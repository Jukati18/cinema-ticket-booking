FROM node:22-alpine AS deps
WORKDIR /app/services/api
COPY packages/shared /app/packages/shared
COPY services/api/package.json services/api/package-lock.json services/api/.npmrc ./
RUN npm ci --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/services/api
COPY --from=deps /app/services/api/node_modules ./node_modules
COPY --from=deps /app/packages /app/packages
COPY services/api/package.json services/api/knexfile.js ./
COPY services/api/db ./db
COPY services/api/src ./src
COPY docs/api /app/docs/api
USER node
EXPOSE 3001
CMD ["node", "src/server.js"]
