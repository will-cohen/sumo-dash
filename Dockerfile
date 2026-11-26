FROM node:20-alpine

WORKDIR /app

# Enable corepack and use pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Install dependencies
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile || pnpm install

# Copy source and config
COPY src ./src
COPY .eleventy.js ./
COPY postcss.config.js ./
COPY tailwind.config.js ./

EXPOSE 8080

CMD ["npx", "@11ty/eleventy", "--serve", "--input=src", "--output=dist"]
