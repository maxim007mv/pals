# Найм (HR System) — КР №3

REST backend (Spring Boot) + веб-клиент в `frontend/`, PostgreSQL, Docker Compose.

## Требования

- Docker Desktop
- JDK 21 и Maven 3.9+ (для `mvn test` без Docker)

## Запуск

```bash
cp .env.example .env   # при необходимости отредактируйте секреты
./backend/start-compose.sh
```

Windows: `powershell -ExecutionPolicy Bypass -File .\backend\start-compose.ps1`

| Назначение | URL |
|---|---|
| Web UI | http://localhost:8080/ |
| Swagger | http://localhost:8080/swagger-ui.html |
| Health | http://localhost:8080/actuator/health |
| API | http://localhost:8080/api |
| PostgreSQL | `localhost:55432`, БД из `POSTGRES_DB` в `.env` |

Администратор задаётся в `.env` (`BOOTSTRAP_ADMIN_*`). После первого входа может потребоваться смена временного пароля.

## Сборка backend локально

Статика копируется из `frontend/` в JAR на фазе `process-resources`:

```bash
cd backend && mvn -q package
mvn -q test
```

## Структура

- `backend/` — Spring Boot API, Flyway, Docker
- `frontend/` — статический веб-интерфейс (отдаётся Spring Boot из `/static`)

Подробности API — `HR-System-FX-frontend-spec.md`, `backend/README.md`.