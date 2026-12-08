FROM mcr.microsoft.com/playwright:v1.57.0-noble AS test

WORKDIR /app
RUN corepack enable
COPY package.json .npmrc ./
RUN pnpm install
COPY src ./src
COPY tests ./tests
COPY .eleventy.js postcss.config.js tailwind.config.js playwright.config.js ./
CMD ["pnpm", "test"]

FROM node:20-alpine AS app

WORKDIR /app

# Enable corepack and use pnpm
RUN corepack enable

# Copy package.json and .npmrc first
COPY package.json .npmrc ./

# Install dependencies (esbuild is allowlisted in package.json)
RUN pnpm install

# Copy remaining source and config files
COPY src ./src
COPY .eleventy.js ./
COPY postcss.config.js ./
COPY tailwind.config.js ./

# Create dist directory for build output
RUN mkdir -p dist/js dist/styles

EXPOSE 8080

CMD ["sh", "-c", "mkdir -p dist/js && npx tailwindcss -i src/styles/main.css -o dist/styles/main.css && pnpm bundle && npx @11ty/eleventy --serve --input=src --output=dist"]
