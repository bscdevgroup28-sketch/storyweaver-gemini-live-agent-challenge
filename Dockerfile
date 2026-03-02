FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Build the frontend if we want to serve it, but for now we focus on backend
RUN npm run build 

ENV PORT=8080
ENV NODE_ENV=production
ENV SERVE_UI=true

CMD ["npm", "start"]
