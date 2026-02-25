FROM node:20-alpine AS base
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/backend/package.json apps/backend/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --filter @f1-tracker/backend... --frozen-lockfile=false
COPY apps/backend apps/backend
COPY packages/shared packages/shared
RUN pnpm --filter @f1-tracker/shared build && pnpm --filter @f1-tracker/backend build

FROM node:20-alpine
WORKDIR /app
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/apps/backend/dist ./dist
COPY --from=base /app/apps/backend/package.json ./package.json
EXPOSE 8080
CMD ["node", "dist/index.js"]
