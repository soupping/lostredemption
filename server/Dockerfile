# 需要 Node ≥ 22.5（内置 node:sqlite）；20 及以下没有该模块，容器会启动即崩
FROM node:24-slim
WORKDIR /app
COPY server/package.json ./
RUN npm install --omit=dev
COPY server/ server/
COPY web/ web/
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server/server.js"]
