# Debian-based Node (the AI model library needs it, alpine won't work)
FROM node:24-slim

WORKDIR /app

# 1. Install packages first → Docker reuses this layer if package.json didn't change
COPY package*.json ./
RUN npm ci

# 2. Then copy the code
COPY . .

ENV NODE_ENV=production
EXPOSE 4000

# Same as npm run dev, without "watch" (no auto-restart in production)
CMD ["./node_modules/.bin/tsx", "src/index.ts"]