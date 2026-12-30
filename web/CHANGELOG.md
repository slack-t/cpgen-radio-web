# Web UI Changelog

Separate from upstream `CHANGELOG_AI.md` so `git merge upstream/main` stays conflict-free.

## Unreleased

- Added self-hosted FastAPI backend (`python/web_api.py`, `python/web_server.py`) and React + Vite +
  TypeScript + Tailwind CSS + Leaflet frontend (`web/`).
- Added multi-stage `Dockerfile`, `docker-compose.yml`, and `web/test_upstream_compat.py`.
