FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json server.mjs server.test.mjs ./
RUN node --test
USER node
EXPOSE 8084
ENTRYPOINT ["node", "server.mjs"]
