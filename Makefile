.PHONY: setup dev build build-prod test clean bundle

setup:
	docker compose build

dev:
	docker compose run --rm --service-ports dev

build:
	docker compose run --rm build

# Native build without Docker (e.g. Netlify); clean install then build
build-prod: clean
	npm i
	npm run build

test:
	docker compose run --rm test

bundle:
	docker compose run --rm build pnpm bundle

clean:
	rm -rf node_modules/
	rm -rf dist/
