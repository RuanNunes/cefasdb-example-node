FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json preferences.mjs ./
USER node
CMD ["node", "preferences.mjs"]
