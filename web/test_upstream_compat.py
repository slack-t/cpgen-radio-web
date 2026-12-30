"""Upstream compatibility contract test for the web backend.

Run after `git merge upstream/main` to verify every upstream Python hook used by
`python/web_api.py` still exists with the expected signature and behavior:

    PYTHONPATH=python python3 web/test_upstream_compat.py
"""

from __future__ import annotations

import inspect
import os
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

import codeplug_analysis
import config
import config_store
import config_tools
import country_names
import cpgen
import device_models
import generation_progress
import map_tiles
import repeater_sources
import web_api


def check_signatures() -> None:
    assert "only" in inspect.signature(cpgen.main).parameters
    assert "zone_progress" in inspect.signature(cpgen.main).parameters
    assert "cancel_event" in inspect.signature(cpgen.main).parameters
    assert "live_extras" in inspect.signature(cpgen.assemble_codeplug).parameters
    assert "with_coverage" in inspect.signature(cpgen.assemble_codeplug).parameters
    assert callable(cpgen.generation_context)
    assert callable(cpgen.country_repeater_memo)
    assert callable(cpgen._build_view_snapshot)
    assert callable(codeplug_analysis.diagnose)
    assert callable(codeplug_analysis.zone_listing)
    assert callable(config_store.read_config)
    assert callable(config_store.write_config)
    assert callable(config_store.append_change_log)
    assert callable(config_store.read_change_log)
    assert callable(config_tools.masked)
    assert callable(config_tools.config_diff)
    assert hasattr(repeater_sources, "SOURCE_CLASSES")
    assert hasattr(map_tiles, "TILE_PROVIDERS")
    assert hasattr(country_names, "GERMAN")
    assert hasattr(device_models, "MANUFACTURERS")
    assert hasattr(generation_progress, "ZoneProgress")
    assert hasattr(config, "SECRET_FIELD_PATHS")


def check_api_smoke() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        cfg = Path(tmp) / "cpgen-config.yaml"
        os.environ["CPGEN_CONFIG_PATH"] = str(cfg)
        client = TestClient(web_api.create_app())

        assert client.get("/api/health").status_code == 200
        assert len(client.get("/api/devices").json()["manufacturers"]) >= 1
        assert len(client.get("/api/meta").json()["repeater_sources"]) >= 1

        init_res = client.post("/api/config/init", json={"callsign": "DL1TEST"})
        assert init_res.status_code == 200, init_res.text
        body = init_res.json()

        save_res = client.put(
            "/api/config",
            json={"data": body["data"], "expected_sha256": body["sha256"]},
        )
        assert save_res.status_code == 200, save_res.text
        assert client.get("/api/config/yaml").status_code == 200
        assert client.get("/api/config/history").status_code == 200
        assert client.get("/api/outputs").status_code == 200


if __name__ == "__main__":
    check_signatures()
    check_api_smoke()
    print("UPSTREAM_COMPAT_OK")
