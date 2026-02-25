FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/frontend/package.json apps/frontend/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --filter @f1-tracker/frontend... --frozen-lockfile=false
COPY apps/frontend apps/frontend
COPY packages/shared packages/shared
RUN pnpm --filter @f1-tracker/shared build && pnpm --filter @f1-tracker/frontend build

FROM nginx:1.27-alpine
COPY --from=build /app/apps/frontend/dist /usr/share/nginx/html
