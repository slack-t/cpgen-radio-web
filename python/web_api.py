"""FastAPI backend wrapping cpgen's existing Python engine for the self-hosted web UI.

Reuses config_store, config_tools, device_models, codeplug_analysis, generation_progress,
map_tiles, country_names, repeater_sources and cpgen directly - zero duplicated radio or
codeplug generation logic.
"""

from __future__ import annotations

import asyncio
import copy
import datetime as _dt
import io
import json
import os
import queue
import sys
import threading
import uuid
import warnings
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, AsyncIterator

import yaml
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import codeplug as codeplug_module
import codeplug_analysis
import config
import config_store
import config_tools
import country_names
import cpgen
import device_models
import generation_progress
import i18n
import map_tiles
import repeater_sources as repeater_sources_module

REPO_ROOT = Path(__file__).resolve().parent.parent
EXAMPLE_CONFIG_PATH = REPO_ROOT / "data" / "cpgen-config.yaml.example"
DEFAULT_STATIC_DIR = REPO_ROOT / "web" / "dist"


def resolve_config_path() -> Path:
    env = os.environ.get("CPGEN_CONFIG_PATH", "").strip()
    return Path(env).expanduser() if env else config.USER_CONFIG_PATH


def resolve_output_dir(cfg_path: Path) -> Path:
    try:
        loaded = config.CpgenConfig.load(cfg_path)
        return loaded.output_dir
    except Exception:
        return config.DEFAULT_OUTPUT_DIR


def _secret_status(raw_data: dict[str, Any]) -> dict[str, bool]:
    status: dict[str, bool] = {}
    for section, key in config.SECRET_FIELD_PATHS:
        block = raw_data.get(section)
        status[f"{section}.{key}"] = bool(isinstance(block, dict) and block.get(key))
    return status


def _preserve_masked_secrets(
    incoming: dict[str, Any], existing: dict[str, Any]
) -> dict[str, Any]:
    """Keep on-disk secret values when the web client sends back the masked sentinel."""
    merged = copy.deepcopy(incoming)
    for section, key in config.SECRET_FIELD_PATHS:
        in_block = merged.get(section)
        ex_block = existing.get(section)
        if isinstance(in_block, dict) and in_block.get(key) == config_tools.MASK:
            if isinstance(ex_block, dict) and key in ex_block:
                in_block[key] = ex_block[key]
            else:
                in_block[key] = ""
    return merged


def _validate_config_dict(data: dict[str, Any]) -> None:
    if not isinstance(data, dict):
        raise ValueError("Configuration root must be a mapping")
    codeplugs = data.get("codeplugs")
    if codeplugs is not None and not isinstance(codeplugs, list):
        raise ValueError("'codeplugs' must be a list")


class ConfigSaveRequest(BaseModel):
    data: dict[str, Any]
    expected_sha256: str | None = None
    reason: str = "Web UI save"


class RawYamlSaveRequest(BaseModel):
    yaml_text: str
    expected_sha256: str | None = None
    reason: str = "Web UI YAML save"


class PreviewRequest(BaseModel):
    with_coverage: bool = False
    ignore_codeplug_overrides: bool | None = None


class GenerateRequest(BaseModel):
    only: str | None = None
    ignore_codeplug_overrides: bool | None = None


class InitConfigRequest(BaseModel):
    callsign: str = Field(default="DL1TEST", max_length=24)
    overwrite: bool = False


class _LineCaptureStream(io.TextIOBase):
    """Forwards writes to a per-job line callback without dropping partial chunks."""

    def __init__(self, on_line: Any) -> None:
        self._on_line = on_line
        self._buf = ""

    def write(self, s: str) -> int:
        if not s:
            return 0
        self._buf += s
        while "\n" in self._buf:
            line, self._buf = self._buf.split("\n", 1)
            text = line.rstrip("\r")
            if text:
                self._on_line(text)
        return len(s)

    def flush(self) -> None:
        if self._buf.strip():
            self._on_line(self._buf.rstrip("\r\n"))
            self._buf = ""


@dataclass
class GenerationJob:
    job_id: str
    only: str | None
    status: str = "running"  # running | completed | failed | cancelled
    return_code: int | None = None
    error: str | None = None
    started_at: str = field(
        default_factory=lambda: _dt.datetime.now().astimezone().isoformat(timespec="seconds")
    )
    finished_at: str | None = None
    logs: list[str] = field(default_factory=list)
    last_progress: dict[str, Any] | None = None
    cancel_event: threading.Event = field(default_factory=threading.Event)
    _subscribers: list[queue.Queue[dict[str, Any]]] = field(default_factory=list)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def publish(self, event: dict[str, Any]) -> None:
        with self._lock:
            if event.get("type") == "log":
                self.logs.append(str(event.get("line", "")))
                if len(self.logs) > 2000:
                    self.logs = self.logs[-1500:]
            elif event.get("type") == "progress":
                self.last_progress = event.get("progress")
            dead: list[queue.Queue[dict[str, Any]]] = []
            for sub in self._subscribers:
                try:
                    sub.put_nowait(event)
                except queue.Full:
                    dead.append(sub)
            for sub in dead:
                self._subscribers.remove(sub)

    def subscribe(self) -> queue.Queue[dict[str, Any]]:
        sub: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=500)
        with self._lock:
            self._subscribers.append(sub)
        return sub

    def unsubscribe(self, sub: queue.Queue[dict[str, Any]]) -> None:
        with self._lock:
            if sub in self._subscribers:
                self._subscribers.remove(sub)

    def to_dict(self) -> dict[str, Any]:
        with self._lock:
            return {
                "job_id": self.job_id,
                "only": self.only,
                "status": self.status,
                "return_code": self.return_code,
                "error": self.error,
                "started_at": self.started_at,
                "finished_at": self.finished_at,
                "progress": self.last_progress,
                "log_count": len(self.logs),
                "logs": self.logs[-200:],
            }


_JOBS: dict[str, GenerationJob] = {}
_JOBS_LOCK = threading.Lock()
_GENERATION_RUN_LOCK = threading.Lock()


def _progress_payload(event: generation_progress.ZoneProgress) -> dict[str, Any]:
    eta_s = generation_progress.overall_eta_seconds(event)
    return {
        **vars(event),
        "phase_label": (
            generation_progress.PHASE_LABELS.get(event.phase)
            or generation_progress.STEP_PHASES.get(event.phase)
            or event.phase
        ),
        "computing": generation_progress.is_computing(event),
        "eta_seconds": eta_s,
        "eta_text": (
            generation_progress.format_eta_duration(int(round(eta_s)))
            if eta_s is not None
            else None
        ),
    }


def _run_generation_job(
    job: GenerationJob,
    cfg_path: Path,
    ignore_codeplug_overrides: bool | None,
) -> None:
    def on_progress(event: generation_progress.ZoneProgress) -> None:
        job.publish({"type": "progress", "progress": _progress_payload(event)})

    def on_line(line: str) -> None:
        job.publish({"type": "log", "line": line})

    stream = _LineCaptureStream(on_line)
    # cpgen.main() writes progress/info to sys.stdout/sys.stderr; serialize runs so two
    # jobs cannot cross-wire each other's redirected streams.
    with _GENERATION_RUN_LOCK:
        old_out, old_err = sys.stdout, sys.stderr
        sys.stdout = stream
        sys.stderr = stream
        try:
            rc = cpgen.main(
                ignore_codeplug_overrides=ignore_codeplug_overrides,
                config_path=cfg_path,
                only=job.only,
                zone_progress=on_progress,
                cancel_event=job.cancel_event,
            )
            stream.flush()
            job.return_code = rc
            if job.cancel_event.is_set():
                job.status = "cancelled"
            elif rc == 0:
                job.status = "completed"
            else:
                job.status = "failed"
                job.error = f"Generation exited with code {rc}"
        except Exception as exc:
            stream.flush()
            if job.cancel_event.is_set():
                job.status = "cancelled"
            else:
                job.status = "failed"
                job.error = str(exc)
                job.publish({"type": "log", "line": f"ERROR: {exc}"})
        finally:
            sys.stdout, sys.stderr = old_out, old_err
            job.finished_at = _dt.datetime.now().astimezone().isoformat(timespec="seconds")
            job.publish({"type": "done", "job": job.to_dict()})


def _safe_child(base: Path, *parts: str) -> Path:
    resolved_base = base.resolve()
    target = resolved_base.joinpath(*parts).resolve()
    if resolved_base not in target.parents and target != resolved_base:
        raise HTTPException(status_code=400, detail="Invalid path")
    return target


def _list_output_entries(output_dir: Path) -> list[dict[str, Any]]:
    if not output_dir.is_dir():
        return []
    entries: list[dict[str, Any]] = []
    for child in sorted(output_dir.iterdir(), key=lambda p: p.name.lower()):
        if not child.is_dir() or child.name.startswith("."):
            continue
        snapshot_path = child / "view-snapshot.json"
        log_path = child / "generate.log"
        zip_path = output_dir / f"{child.name}.zip"
        pdf_files = sorted(child.glob("*.pdf"))
        pdf_name = pdf_files[0].name if pdf_files else None
        csv_count = len(list(child.rglob("*.csv"))) + len(list(child.rglob("*.CSV")))
        yaml_count = len(list(child.rglob("*.yaml")))

        mtime = child.stat().st_mtime
        if snapshot_path.is_file():
            mtime = max(mtime, snapshot_path.stat().st_mtime)
        elif log_path.is_file():
            mtime = max(mtime, log_path.stat().st_mtime)

        summary: dict[str, Any] | None = None
        if snapshot_path.is_file():
            try:
                snap = json.loads(snapshot_path.read_text(encoding="utf-8"))
                summary = {
                    "identity": snap.get("identity"),
                    "stats": {
                        k: snap.get("stats", {}).get(k)
                        for k in (
                            "channels",
                            "max_channels",
                            "zones",
                            "max_zones",
                            "contacts",
                            "max_contacts",
                            "roaming_zones",
                            "scan_lists",
                        )
                    },
                    "source_config_sha256": snap.get("source_config_sha256"),
                }
            except Exception:
                summary = None

        entries.append(
            {
                "folder": child.name,
                "has_snapshot": snapshot_path.is_file(),
                "has_log": log_path.is_file(),
                "has_zip": zip_path.is_file(),
                "zip_size_bytes": zip_path.stat().st_size if zip_path.is_file() else None,
                "pdf_filename": pdf_name,
                "csv_count": csv_count,
                "yaml_count": yaml_count,
                "updated_at": _dt.datetime.fromtimestamp(mtime).astimezone().isoformat(timespec="seconds"),
                "summary": summary,
            }
        )
    entries.sort(key=lambda e: str(e.get("updated_at") or ""), reverse=True)
    return entries


def create_app() -> FastAPI:
    app = FastAPI(
        title="cpgen Radio Web API",
        version=config.APP_VERSION,
        description="Self-hosted web API wrapping cpgen's amateur radio codeplug engine.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        cfg_path = resolve_config_path()
        return {
            "status": "ok",
            "version": config.APP_VERSION,
            "config_path": str(cfg_path),
            "config_exists": cfg_path.is_file(),
            "output_dir": str(resolve_output_dir(cfg_path)),
        }

    @app.get("/api/devices")
    def get_devices() -> dict[str, Any]:
        manufacturers: list[dict[str, Any]] = []
        for maker in device_models.MANUFACTURERS:
            models = device_models.manufacturer_models(maker)
            model_list = [
                device_models.device_info(maker, model)
                for _key, model in sorted(models.items(), key=lambda item: item[0].lower())
            ]
            manufacturers.append(
                {
                    "name": maker,
                    "models": model_list,
                    "config_fields": sorted(device_models.config_fields(maker)),
                }
            )
        return {"manufacturers": manufacturers}

    @app.get("/api/meta")
    def get_meta() -> dict[str, Any]:
        sources: list[dict[str, Any]] = []
        for cls, _config_method in repeater_sources_module.SOURCE_CLASSES:
            sources.append(
                {
                    "key": cls.key,
                    "label": cls.label,
                    "role": cls.role,
                    "needs_token": cls.needs_token,
                    "url": cls.url,
                    "description": cls.description,
                    "countries": sorted(cls.countries) if cls.countries else None,
                    "modes": sorted(modes) if (modes := getattr(cls, "modes", None)) else None,
                }
            )
        countries = [
            {"key": key, "german": de}
            for key, de in sorted(country_names.GERMAN.items(), key=lambda kv: kv[0])
        ]
        providers = [
            {
                "key": key,
                "label": info["label"],
                "url": info["url"],
                "attribution": info["attribution"],
                "subdomains": info["subdomains"],
            }
            for key, info in map_tiles.TILE_PROVIDERS.items()
        ]
        return {
            "repeater_sources": sources,
            "countries": countries,
            "map_providers": providers,
            "default_map_provider": map_tiles.DEFAULT_PROVIDER,
            "phase_labels": generation_progress.PHASE_LABELS,
            "step_phases": generation_progress.STEP_PHASES,
        }

    @app.get("/api/config")
    def get_config() -> dict[str, Any]:
        cfg_path = resolve_config_path()
        exists = cfg_path.is_file()
        try:
            raw_data, sha = config_store.read_config(cfg_path)
        except config.CpgenConfigError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return {
            "exists": exists,
            "config_path": str(cfg_path),
            "sha256": sha,
            "data": config_tools.masked(raw_data),
            "secret_status": _secret_status(raw_data),
        }

    @app.post("/api/config/init")
    def init_config(req: InitConfigRequest) -> dict[str, Any]:
        cfg_path = resolve_config_path()
        if cfg_path.is_file() and not req.overwrite:
            raise HTTPException(status_code=409, detail="Configuration file already exists")
        if not EXAMPLE_CONFIG_PATH.is_file():
            raise HTTPException(status_code=500, detail="Example config template missing")
        raw = yaml.safe_load(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8")) or {}
        callsign = req.callsign.strip().upper() or "DL1TEST"
        raw["callsign"] = callsign
        if isinstance(raw.get("codeplugs"), list):
            for entry in raw["codeplugs"]:
                if isinstance(entry, dict) and entry.get("callsign") == "DL1TEST":
                    entry["callsign"] = callsign
        new_sha = config_store.write_config(cfg_path, raw, expected_sha256=None, backup=True)
        config_store.append_change_log(
            cfg_path,
            actor="user",
            summary="Initialized configuration from template",
            reason="Web UI setup",
        )
        return {
            "exists": True,
            "config_path": str(cfg_path),
            "sha256": new_sha,
            "data": config_tools.masked(raw),
            "secret_status": _secret_status(raw),
        }

    @app.put("/api/config")
    def save_config(req: ConfigSaveRequest) -> dict[str, Any]:
        cfg_path = resolve_config_path()
        try:
            _validate_config_dict(req.data)
            existing, _cur_sha = config_store.read_config(cfg_path)
            merged = _preserve_masked_secrets(req.data, existing)
            diff_text = config_tools.config_diff(existing, merged)
            new_sha = config_store.write_config(
                cfg_path,
                merged,
                expected_sha256=req.expected_sha256,
                backup=True,
            )
            config_store.append_change_log(
                cfg_path,
                actor="user",
                summary="Updated configuration in Web UI",
                reason=req.reason,
                details={"diff": diff_text[:4000]} if diff_text else None,
            )
        except config_store.ConfigChangedError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except (config.CpgenConfigError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        return {
            "sha256": new_sha,
            "data": config_tools.masked(merged),
            "secret_status": _secret_status(merged),
        }

    @app.get("/api/config/yaml")
    def get_config_yaml() -> dict[str, Any]:
        cfg_path = resolve_config_path()
        raw_data, sha = config_store.read_config(cfg_path)
        masked_data = config_tools.masked(raw_data)
        yaml_text = yaml.safe_dump(masked_data, allow_unicode=True, sort_keys=False) if masked_data else ""
        return {
            "config_path": str(cfg_path),
            "sha256": sha,
            "yaml_text": yaml_text,
        }

    @app.put("/api/config/yaml")
    def save_config_yaml(req: RawYamlSaveRequest) -> dict[str, Any]:
        cfg_path = resolve_config_path()
        try:
            parsed = yaml.safe_load(req.yaml_text) if req.yaml_text.strip() else {}
            if not isinstance(parsed, dict):
                raise ValueError("YAML must contain a mapping at top level")
            _validate_config_dict(parsed)
            existing, _cur_sha = config_store.read_config(cfg_path)
            merged = _preserve_masked_secrets(parsed, existing)
            diff_text = config_tools.config_diff(existing, merged)
            new_sha = config_store.write_config(
                cfg_path,
                merged,
                expected_sha256=req.expected_sha256,
                backup=True,
            )
            config_store.append_change_log(
                cfg_path,
                actor="user",
                summary="Updated raw YAML in Web UI",
                reason=req.reason,
                details={"diff": diff_text[:4000]} if diff_text else None,
            )
        except yaml.YAMLError as exc:
            raise HTTPException(status_code=422, detail=f"Invalid YAML: {exc}") from exc
        except config_store.ConfigChangedError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except (config.CpgenConfigError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        return {
            "sha256": new_sha,
            "data": config_tools.masked(merged),
            "secret_status": _secret_status(merged),
        }

    @app.get("/api/config/history")
    def get_config_history(limit: int = Query(default=100, ge=1, le=500)) -> dict[str, Any]:
        cfg_path = resolve_config_path()
        entries = config_store.read_change_log(cfg_path, limit=limit)
        rendered: list[dict[str, Any]] = []
        for entry in entries:
            item = dict(entry)
            item["summary_text"] = i18n.render(entry.get("summary", ""), i18n.english, separator="; ")
            rendered.append(item)
        return {"entries": rendered}

    @app.post("/api/codeplugs/{codeplug_name}/preview")
    def preview_codeplug(codeplug_name: str, req: PreviewRequest) -> dict[str, Any]:
        cfg_path = resolve_config_path()
        if not cfg_path.is_file():
            raise HTTPException(status_code=404, detail="No configuration file found")
        sha = config_store.file_sha256(cfg_path)
        try:
            cpgen_cfg = config.CpgenConfig.load(cfg_path)
        except config.CpgenConfigError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        ignore_overrides = (
            req.ignore_codeplug_overrides
            if req.ignore_codeplug_overrides is not None
            else (not cpgen_cfg.expert_mode)
        )
        pairs = cpgen_cfg.codeplugs(ignore_overrides=ignore_overrides)
        match = next(
            (
                (backend_cfg, cp)
                for backend_cfg, cp in pairs
                if codeplug_module.same_codeplug_name(cp.name, codeplug_name)
            ),
            None,
        )
        if match is None:
            raise HTTPException(status_code=404, detail=f"Codeplug '{codeplug_name}' not found")

        backend_cfg, cp = match
        captured_warnings: list[str] = []
        try:
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always")
                with cpgen.country_repeater_memo({}):
                    ctx = cpgen.generation_context(cpgen_cfg)
                    built_cp, model, total_repeaters = cpgen.assemble_codeplug(
                        ctx,
                        backend_cfg,
                        cp,
                        cp.name,
                        live_extras=False,
                        with_coverage=req.with_coverage,
                    )
                captured_warnings = [str(w.message) for w in caught]
        except cpgen.AssemblyFailed as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Preview failed: {exc}") from exc

        snapshot = cpgen._build_view_snapshot(built_cp, model, source_config_sha256=sha)
        diagnosis = codeplug_analysis.diagnose(built_cp, model).as_dict(top_zones=30)
        zones = codeplug_analysis.zone_listing(built_cp)
        return {
            "codeplug": built_cp.name,
            "manufacturer": built_cp.manufacturer,
            "model": model.name,
            "total_repeaters": total_repeaters,
            "diagnosis": diagnosis,
            "zones": zones,
            "snapshot": snapshot,
            "warnings": captured_warnings,
        }

    @app.post("/api/generate")
    def start_generation(req: GenerateRequest) -> dict[str, Any]:
        cfg_path = resolve_config_path()
        if not cfg_path.is_file():
            raise HTTPException(status_code=404, detail="No configuration file found")
        job_id = uuid.uuid4().hex[:12]
        job = GenerationJob(job_id=job_id, only=req.only)
        with _JOBS_LOCK:
            _JOBS[job_id] = job
        worker = threading.Thread(
            target=_run_generation_job,
            args=(job, cfg_path, req.ignore_codeplug_overrides),
            daemon=True,
            name=f"cpgen-web-gen-{job_id}",
        )
        worker.start()
        return job.to_dict()

    @app.get("/api/generate")
    def list_jobs() -> dict[str, Any]:
        with _JOBS_LOCK:
            jobs = [j.to_dict() for j in _JOBS.values()]
        jobs.sort(key=lambda item: str(item.get("started_at") or ""), reverse=True)
        return {"jobs": jobs[:20]}

    @app.get("/api/generate/{job_id}")
    def get_job(job_id: str) -> dict[str, Any]:
        with _JOBS_LOCK:
            job = _JOBS.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Generation job not found")
        return job.to_dict()

    @app.post("/api/generate/{job_id}/cancel")
    def cancel_job(job_id: str) -> dict[str, Any]:
        with _JOBS_LOCK:
            job = _JOBS.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Generation job not found")
        job.cancel_event.set()
        job.publish({"type": "log", "line": "Cancellation requested…"})
        return {"status": "cancelling", "job_id": job_id}

    @app.get("/api/generate/{job_id}/events")
    async def stream_job_events(job_id: str) -> StreamingResponse:
        with _JOBS_LOCK:
            job = _JOBS.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Generation job not found")

        sub = job.subscribe()

        async def event_generator() -> AsyncIterator[str]:
            try:
                # Send initial snapshot so reconnecting clients immediately sync state.
                initial = {"type": "init", "job": job.to_dict()}
                yield f"data: {json.dumps(initial, ensure_ascii=False)}\n\n"
                if job.status != "running":
                    yield f"data: {json.dumps({'type': 'done', 'job': job.to_dict()}, ensure_ascii=False)}\n\n"
                    return
                while True:
                    try:
                        event = await asyncio.to_thread(sub.get, True, 1.0)
                        yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
                        if event.get("type") == "done":
                            return
                    except queue.Empty:
                        if job.status != "running":
                            yield f"data: {json.dumps({'type': 'done', 'job': job.to_dict()}, ensure_ascii=False)}\n\n"
                            return
                        yield ": keep-alive\n\n"
            finally:
                job.unsubscribe(sub)

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/api/outputs")
    def list_outputs() -> dict[str, Any]:
        cfg_path = resolve_config_path()
        out_dir = resolve_output_dir(cfg_path)
        return {
            "output_dir": str(out_dir),
            "outputs": _list_output_entries(out_dir),
        }

    @app.get("/api/outputs/{folder}/snapshot")
    def get_output_snapshot(folder: str) -> dict[str, Any]:
        out_dir = resolve_output_dir(resolve_config_path())
        snap_path = _safe_child(out_dir, folder, "view-snapshot.json")
        if not snap_path.is_file():
            raise HTTPException(status_code=404, detail="Snapshot not found")
        try:
            return json.loads(snap_path.read_text(encoding="utf-8"))
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to read snapshot: {exc}") from exc

    @app.get("/api/outputs/{folder}/files")
    def list_output_files(folder: str) -> dict[str, Any]:
        out_dir = resolve_output_dir(resolve_config_path())
        folder_path = _safe_child(out_dir, folder)
        if not folder_path.is_dir():
            raise HTTPException(status_code=404, detail="Output folder not found")
        files: list[dict[str, Any]] = []
        for path in sorted(folder_path.rglob("*")):
            if not path.is_file() or path.name.startswith("."):
                continue
            rel = path.relative_to(folder_path).as_posix()
            files.append(
                {
                    "path": rel,
                    "size_bytes": path.stat().st_size,
                    "kind": path.suffix.lower().lstrip("."),
                }
            )
        zip_path = _safe_child(out_dir, f"{folder}.zip")
        return {
            "folder": folder,
            "has_zip": zip_path.is_file(),
            "zip_filename": f"{folder}.zip" if zip_path.is_file() else None,
            "files": files,
        }

    @app.get("/api/outputs/{folder}/download-zip")
    def download_output_zip(folder: str) -> FileResponse:
        out_dir = resolve_output_dir(resolve_config_path())
        zip_path = _safe_child(out_dir, f"{folder}.zip")
        if not zip_path.is_file():
            raise HTTPException(status_code=404, detail="ZIP archive not found")
        return FileResponse(zip_path, filename=zip_path.name, media_type="application/zip")

    @app.get("/api/outputs/{folder}/file/{file_path:path}")
    def download_output_file(folder: str, file_path: str) -> FileResponse:
        out_dir = resolve_output_dir(resolve_config_path())
        target = _safe_child(out_dir, folder, file_path)
        if not target.is_file():
            raise HTTPException(status_code=404, detail="File not found")
        media = "application/pdf" if target.suffix.lower() == ".pdf" else "application/octet-stream"
        return FileResponse(target, filename=target.name, media_type=media)

    static_env = os.environ.get("CPGEN_STATIC_DIR", "").strip()
    static_dir = Path(static_env).expanduser() if static_env else DEFAULT_STATIC_DIR
    if static_dir.is_dir():
        assets_dir = static_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa_fallback(full_path: str) -> FileResponse:
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API endpoint not found")
            candidate = (static_dir / full_path).resolve()
            if (
                static_dir.resolve() in candidate.parents
                and candidate.is_file()
            ):
                return FileResponse(candidate)
            return FileResponse(static_dir / "index.html")

    return app


app = create_app()
