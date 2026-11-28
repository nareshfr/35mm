"""
35mm Python FastAPI Taste & Recommendation Server
Run locally:
  cd backend && source .venv/bin/activate && uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

from collections import defaultdict, deque
import ipaddress
import math
import os
import threading
import time
from typing import Any, Deque, Dict, List, Optional, Tuple

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from taste_engine import classify_archetype, compute_galaxy_graph, compute_taste_fusion
from agent import AssistantContext, AssistantResponse, run_assistant_agent

app = FastAPI(title="35mm Taste Engine API", version="1.0.0")


class SlidingWindowRateLimiter:
    """Thread-safe in-memory per-IP sliding-window rate limiter."""

    def __init__(self, window_seconds: float = 60.0) -> None:
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._hits: Dict[Tuple[str, str], Deque[float]] = defaultdict(deque)

    def check(self, bucket: str, client_ip: str, limit: int) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        key = (bucket, client_ip)
        with self._lock:
            q = self._hits[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(math.ceil(q[0] + self.window_seconds - now)))
                return False, retry_after
            q.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


_rate_limiter = SlidingWindowRateLimiter(window_seconds=60.0)


def reset_rate_limits() -> None:
    """Clear all in-memory rate-limit counters (intended for tests)."""
    _rate_limiter.reset()


def _get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            try:
                return str(ipaddress.ip_address(first))
            except ValueError:
                pass
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _rate_limit_dependency(bucket: str, limit: int):
    def _enforce(request: Request) -> None:
        client_ip = _get_client_ip(request)
        allowed, retry_after = _rate_limiter.check(bucket, client_ip, limit)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded. Please try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    return _enforce


_limit_assistant = _rate_limit_dependency("assistant", 20)
_limit_fusion = _rate_limit_dependency("fusion", 60)
_limit_galaxy = _rate_limit_dependency("galaxy", 60)
_limit_archetype = _rate_limit_dependency("archetype", 60)

# Allow local Vite origins plus optional deployed VITE_FRONTEND_URL
allowed_origins: List[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
extra_origin = (os.getenv("VITE_FRONTEND_URL") or "").strip().rstrip("/")
if extra_origin and extra_origin not in allowed_origins:
    allowed_origins.append(extra_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class MediaItemPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[Any] = None
    title: Optional[str] = ""
    category: Optional[str] = None
    mediaType: Optional[str] = None
    media_type: Optional[str] = None
    genres: List[str] = Field(default_factory=list)
    genre: Optional[str] = None
    rating: Optional[float] = None
    status: Optional[str] = None
    year: Optional[int] = None
    poster: Optional[str] = None
    poster_url: Optional[str] = None
    favorite: Optional[bool] = False
    is_favourite: Optional[bool] = False
    completedAt: Optional[str] = None
    completed_at: Optional[str] = None
    updatedAt: Optional[str] = None
    updated_at: Optional[str] = None


class FusionRequest(BaseModel):
    user_a_items: List[MediaItemPayload] = Field(default_factory=list, max_length=500)
    user_b_items: List[MediaItemPayload] = Field(default_factory=list, max_length=500)
    catalog_pool: List[MediaItemPayload] = Field(default_factory=list, max_length=500)
    user_a_name: str = "You"
    user_b_name: str = "Friend"


class GalaxyRequest(BaseModel):
    items: List[MediaItemPayload] = Field(default_factory=list, max_length=500)


class ArchetypeRequest(BaseModel):
    items: List[MediaItemPayload] = Field(default_factory=list, max_length=500)


class AssistantRequest(BaseModel):
    message: str = Field(default="", max_length=600)
    context: Optional[AssistantContext] = None


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "engine": "35mm-sklearn-v1"}


@app.post("/api/fusion", dependencies=[Depends(_limit_fusion)])
def api_fusion(req: FusionRequest) -> Dict[str, Any]:
    try:
        return compute_taste_fusion(
            user_a_items=[it.model_dump() for it in req.user_a_items],
            user_b_items=[it.model_dump() for it in req.user_b_items],
            catalog_pool=[it.model_dump() for it in req.catalog_pool],
            user_a_name=req.user_a_name,
            user_b_name=req.user_b_name,
        )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Computation error")


@app.post("/api/galaxy", dependencies=[Depends(_limit_galaxy)])
def api_galaxy(req: GalaxyRequest) -> Dict[str, Any]:
    try:
        return compute_galaxy_graph([it.model_dump() for it in req.items])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Computation error")


@app.post("/api/archetype", dependencies=[Depends(_limit_archetype)])
def api_archetype(req: ArchetypeRequest) -> Dict[str, Any]:
    try:
        return classify_archetype([it.model_dump() for it in req.items])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Computation error")


@app.post("/api/assistant", response_model=AssistantResponse, dependencies=[Depends(_limit_assistant)])
def api_assistant(req: AssistantRequest) -> Dict[str, Any]:
    try:
        return run_assistant_agent(req.message, req.context)
    except Exception:
        # Never expose raw tracebacks or environment secrets to client
        return AssistantResponse(
            actions=[],
            reply="Could not process request right now. Try a direct command like 'Add LOST to watchlist'.",
        ).model_dump()
