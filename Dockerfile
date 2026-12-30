# Stage 1: Build React + Vite frontend
FROM node:22-slim AS frontend-builder
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: Headless Python FastAPI runtime serving API + built SPA
FROM python:3.12-slim AS runtime
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/python \
    CPGEN_STATIC_DIR=/app/web/dist \
    CPGEN_WEB_HOST=0.0.0.0 \
    CPGEN_WEB_PORT=8000

RUN pip install --no-cache-dir --upgrade pip

# Read headless runtime deps dynamically from upstream pyproject.toml (skipping GUI/desktop-only packages)
COPY pyproject.toml ./
COPY web/requirements.txt ./web/requirements.txt
RUN python -c 'import pathlib, tomllib; \
    deps = tomllib.loads(pathlib.Path("pyproject.toml").read_text())["dependency-groups"]["runtime"]; \
    skip = ("pyside6", "pywin", "winrt-", "openpyxl", "bleak", "pyserial", "mcp"); \
    keep = [d for d in deps if not d.lower().startswith(skip)]; \
    pathlib.Path("/tmp/engine-reqs.txt").write_text("\n".join(keep) + "\n")' \
    && pip install --no-cache-dir -r /tmp/engine-reqs.txt -r web/requirements.txt \
    && rm -f /tmp/engine-reqs.txt

COPY python/ ./python/
COPY data/ ./data/
COPY --from=frontend-builder /app/web/dist ./web/dist

EXPOSE 8000

CMD ["python", "python/web_server.py", "--host", "0.0.0.0", "--port", "8000"]
