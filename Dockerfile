# your node version
FROM public.ecr.aws/docker/library/node:20-alpine AS build

WORKDIR /app

COPY ./package*.json .
COPY ./node_modules ./node_modules


COPY . .

RUN npm run build

FROM public.ecr.aws/docker/library/node:20-alpine AS prod

WORKDIR /app

COPY ./package*.json .
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
