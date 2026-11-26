.PHONY: setup dev build test clean

setup:
	docker compose build

dev:
	docker compose run --rm dev

build:
	docker compose run --rm build npx @11ty/eleventy --input=src --output=dist

test:
	docker compose run --rm test

clean:
	rm -rf dist/
