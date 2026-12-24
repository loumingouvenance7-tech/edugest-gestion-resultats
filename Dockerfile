FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
COPY server/package*.json ./server/
RUN npm ci --include=dev && npm ci --prefix server --omit=dev
COPY . .
RUN npm run build -- --configLoader runner
ENV NODE_ENV=production
CMD ["npm", "run", "start:hosted"]