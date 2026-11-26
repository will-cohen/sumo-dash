.PHONY: setup dev build test clean bundle

setup:
	docker compose build

dev:
	docker compose run --rm --service-ports dev

build:
	docker compose run --rm build

test:
	docker compose run --rm test

bundle:
	docker compose run --rm build pnpm bundle

clean:
	rm -rf dist/
