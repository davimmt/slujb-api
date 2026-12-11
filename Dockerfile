FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# O build valida o openapi.yaml e os dados; se falhar, a imagem não é criada.
RUN npm run build

EXPOSE 8080
CMD ["node", "scripts/serve.mjs", "dist", "8080"]
