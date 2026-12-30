"""Entry point to launch the self-hosted cpgen web server (uvicorn + FastAPI)."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the cpgen self-hosted web application.")
    parser.add_argument("--host", default=os.environ.get("CPGEN_WEB_HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("CPGEN_WEB_PORT", "8000")))
    parser.add_argument("--config", default=os.environ.get("CPGEN_CONFIG_PATH", ""))
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()

    if args.config:
        os.environ["CPGEN_CONFIG_PATH"] = str(Path(args.config).expanduser())

    uvicorn.run(
        "web_api:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
        log_level="info",
    )


if __name__ == "__main__":
    main()
