FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY src ./src
COPY drizzle ./drizzle
USER node
EXPOSE 3000
CMD ["sh", "-c", "node src/db/migrate.ts && node src/main.ts"]
