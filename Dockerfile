FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json preferences.mjs ./
USER node
ENTRYPOINT ["node", "preferences.mjs"]
