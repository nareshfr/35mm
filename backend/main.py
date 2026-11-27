"""
35mm Python FastAPI Taste & Recommendation Server
Run locally:
  cd backend && source .venv/bin/activate && uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from taste_engine import classify_archetype, compute_galaxy_graph, compute_taste_fusion
from agent import AssistantContext, AssistantResponse, run_assistant_agent

app = FastAPI(title="35mm Taste Engine API", version="1.0.0")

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
    user_a_items: List[MediaItemPayload] = Field(default_factory=list)
    user_b_items: List[MediaItemPayload] = Field(default_factory=list)
    catalog_pool: List[MediaItemPayload] = Field(default_factory=list)
    user_a_name: str = "You"
    user_b_name: str = "Friend"


class GalaxyRequest(BaseModel):
    items: List[MediaItemPayload] = Field(default_factory=list)


class ArchetypeRequest(BaseModel):
    items: List[MediaItemPayload] = Field(default_factory=list)


class AssistantRequest(BaseModel):
    message: str = Field(default="", max_length=1000)
    context: Optional[AssistantContext] = None


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "engine": "35mm-sklearn-v1"}


@app.post("/api/fusion")
def api_fusion(req: FusionRequest) -> Dict[str, Any]:
    return compute_taste_fusion(
        user_a_items=[it.model_dump() for it in req.user_a_items],
        user_b_items=[it.model_dump() for it in req.user_b_items],
        catalog_pool=[it.model_dump() for it in req.catalog_pool],
        user_a_name=req.user_a_name,
        user_b_name=req.user_b_name,
    )


@app.post("/api/galaxy")
def api_galaxy(req: GalaxyRequest) -> Dict[str, Any]:
    return compute_galaxy_graph([it.model_dump() for it in req.items])


@app.post("/api/archetype")
def api_archetype(req: ArchetypeRequest) -> Dict[str, Any]:
    return classify_archetype([it.model_dump() for it in req.items])


@app.post("/api/assistant", response_model=AssistantResponse)
def api_assistant(req: AssistantRequest) -> Dict[str, Any]:
    try:
        return run_assistant_agent(req.message, req.context)
    except Exception:
        # Never expose raw tracebacks or environment secrets to client
        return AssistantResponse(
            actions=[],
            reply="Could not process request right now. Try a direct command like 'Add LOST to watchlist'.",
        ).model_dump()
