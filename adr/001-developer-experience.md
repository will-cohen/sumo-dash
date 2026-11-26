
# ADR 001: Developer Experience

## Context

The app is a monorepo, which means all code for different parts of the application is contained within a single repository. This has implications for dependency management, build processes, and developer workflows.

## Decision

### 1. Docker is the only toolchain
- **Everything runs in containers**: building, running, testing, linting, type-checking, seeding, and one-off scripts. No Node.js, package manager, Redis, or S3 tooling is required or used on the host.
- **Host prerequisites are only**: Docker (with Compose v2), `make`, and `git`.
- Source code is bind-mounted into containers for live reload. `node_modules` lives in named Docker volumes, never on the host, so native modules are built for the container's OS and architecture rather than the host's.
- The workspace package manager (pnpm, enabled via corepack inside the image) runs only in containers.

### 2. Makefile as the task interface
- All developer tasks run via `make` (e.g., `make dev`, `make test`, `make build`).
- The Makefile abstracts away Docker complexity. Developers don't think about containers; they just run commands.
- This makes onboarding trivial: `make setup`, `make dev`, and you're running code.

### 3. Live reload and development ergonomics
- Source code is bind-mounted into containers so changes reflect immediately without rebuilding.
- No need to restart the dev server when you edit files (via standard hot-module-reload patterns in the code).
- Build artifacts and node_modules are in named volumes so they're persistent and fast.

## Consequences

**Positive:**
- **Consistency**: Everyone's environment is identical. No "works on my machine" divergence.
- **Reproducibility**: Build artifacts are deterministic. The same code always produces the same output.
- **Onboarding**: New contributors need only Docker and `make`. No Node.js version manager, no pnpm install debugging.
- **CI/CD simplicity**: The same containers run locally and in CI. Test failures are reproducible.
- **Isolation**: Different projects and versions don't conflict. Each container is its own world.

**Negative:**
- **Initial friction**: Setting up Docker is slower than `npm install` for someone new to containers.
- **Debugging overhead**: Logs and errors are inside containers. Debugging requires understanding container workflows.
- **Performance on non-Linux**: Docker on macOS and Windows adds overhead. Local rebuilds can be slower than native builds.
- **Disk space**: Named volumes and images consume more disk than local node_modules.

**Neutral:**
- **Learning curve**: Developers unfamiliar with Docker need to invest time upfront. This pays off in reduced friction later.
- **Trade-off**: We're trading initial setup complexity for eliminated environmental divergence later.