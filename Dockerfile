FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=node:node app/package.json ./
COPY --chown=node:node app/public ./public
COPY --chown=node:node app/src ./src
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV NODE_ENV=production CARELOOP_HOSTED_DEMO=1 PORT=8080
EXPOSE 8080
CMD ["node","src/server.js"]
