.PHONY: setup dev build test clean

setup:
	docker compose build

dev:
	docker compose run --rm dev

build:
	docker compose run --rm build

test:
	docker compose run --rm test

clean:
	rm -rf dist/
