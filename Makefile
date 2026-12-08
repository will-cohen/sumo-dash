.PHONY: setup dev build build-prod test clean bundle lock

setup:
	docker compose build $(SERVICES)

dev:
	docker compose run --rm --service-ports dev

build:
	docker compose run --rm build

# Native build without Docker (e.g. Netlify); clean install then build
build-prod: clean
	npm i
	npm run build

test:
	docker compose run --rm test $(TEST_ARGS)

lock:
	docker run --rm --user "$$(id -u):$$(id -g)" -e HOME=/tmp -v "$(CURDIR):/app" -w /app node:20-alpine npm install --package-lock-only --ignore-scripts

bundle:
	docker compose run --rm build pnpm bundle

clean:
	rm -rf node_modules/
	rm -rf dist/
