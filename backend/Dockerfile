FROM node:20-alpine

WORKDIR /app

COPY backend/package*.json ./
RUN npm install

COPY backend/ .
COPY schema.cql ./schema.cql
COPY frontend/ ./frontend/

EXPOSE 3000

CMD ["node", "src/server.js"]
