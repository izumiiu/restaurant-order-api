# ================= Stage 1: build (ครัว) =================
FROM node:22-slim AS build
WORKDIR /app
ENV MONGOMS_DISABLE_POSTINSTALL=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ================= Stage 2: run (จานที่เสิร์ฟ) =================
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev 

COPY --from=build /app/dist ./dist

# logger เขียนไฟล์ลง /app/logs ต้องให้ user node มีสิทธิ์เขียน
RUN mkdir logs && chown node:node logs
USER node

EXPOSE 3500
CMD ["node", "dist/server.js"]