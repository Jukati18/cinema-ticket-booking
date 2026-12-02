FROM node:22-alpine AS build
WORKDIR /app/apps/web
COPY packages/shared /app/packages/shared
COPY apps/web/package.json apps/web/package-lock.json apps/web/.npmrc ./
RUN npm ci
COPY apps/web .
# VITE_* values are baked into the bundle at build time: never put secrets here.
ARG VITE_API_URL
ARG VITE_DATA_SOURCE=mock
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_DATA_SOURCE=$VITE_DATA_SOURCE
RUN npm run build

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
