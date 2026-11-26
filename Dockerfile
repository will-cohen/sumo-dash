FROM node:20-alpine

WORKDIR /app

# Enable corepack and use pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy package.json and .npmrc first
COPY package.json .npmrc ./

# Install dependencies (allow build scripts for esbuild)
RUN pnpm install --allow-build=esbuild

# Copy remaining source and config files
COPY src ./src
COPY .eleventy.js ./
COPY postcss.config.js ./
COPY tailwind.config.js ./

# Create dist directory for build output
RUN mkdir -p dist/js dist/styles

EXPOSE 8080

CMD ["sh", "-c", "mkdir -p dist/js && npx tailwindcss -i src/styles/main.css -o dist/styles/main.css && pnpm bundle && npx @11ty/eleventy --serve --input=src --output=dist"]

