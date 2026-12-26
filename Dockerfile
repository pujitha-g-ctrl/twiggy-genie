FROM node:22-slim

WORKDIR /app

# Copy package manifests and install dependencies
COPY package.json package-lock.json* ./
RUN npm ci || npm install

# Copy application source and official competition dataset
COPY . .

# Build the React/Vite frontend
RUN npm run build

# Ensure database directory exists and seed official dataset (120 / 3,000 / 40)
RUN mkdir -p /app/data && npm run seed

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
