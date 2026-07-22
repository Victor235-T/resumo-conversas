FROM node:20-alpine

WORKDIR /app
ENV TZ=America/Bahia
ENV NODE_ENV=production

RUN apk add --no-cache tzdata

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

EXPOSE 3000
CMD ["node", "src/index.js"]
