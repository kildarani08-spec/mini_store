# Stage 1: build the React app into plain HTML/JS/CSS files
FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .

# VITE_ values are baked into the JS at build time → passed as build args
ARG VITE_API_URL
ARG VITE_IMAGE_BASE_URL
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_IMAGE_BASE_URL=$VITE_IMAGE_BASE_URL
RUN npm run build

# Stage 2: a tiny web server with only the built files (no Node, no node_modules)
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80