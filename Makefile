.PHONY: setup dev build test clean bundle

setup:
	docker compose build

dev:
	docker compose run --rm --service-ports dev

build:
	docker compose run --rm build sh -c "pnpm bundle && npx @11ty/eleventy --input=src --output=dist"

test:
	docker compose run --rm test

bundle:
	docker compose run --rm build pnpm bundle

clean:
	rm -rf dist/
