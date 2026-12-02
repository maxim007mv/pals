#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [[ ! -f .env ]]; then cp .env.example .env; fi
docker compose --env-file .env -f backend/docker-compose.yml up -d --build --wait
echo "Web UI:      http://localhost:8080/"
echo "Swagger:     http://localhost:8080/swagger-ui.html"
echo "Health:      http://localhost:8080/actuator/health"
echo "REST API:    http://localhost:8080/api"