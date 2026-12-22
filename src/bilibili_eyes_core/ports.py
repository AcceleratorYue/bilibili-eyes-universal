"""Cross-host configuration and abstract port protocols for bilibili_eyes_core."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol, Sequence, runtime_checkable


def default_data_dir() -> Path:
    """Resolve persistent cache/state directory cross-platform."""
    env = str(os.environ.get("BILIBILI_EYES_DATA_DIR") or "").strip()
    if env:
        return Path(env).expanduser().resolve()
    xdg = str(os.environ.get("XDG_DATA_HOME") or "").strip()
    if xdg:
        return (Path(xdg) / "bilibili-eyes").resolve()
    return (Path.home() / ".bilibili-eyes").resolve()


@dataclass
class EyesConfig:
    """Host-agnostic runtime configuration (env-friendly, zero framework dependency)."""

    data_dir: Path = field(default_factory=default_data_dir)
    sessdata: str = ""
    user_agent: str = ""
    request_timeout: int = 20
    request_interval: float = 0.8
    archive_fallback_enabled: bool = True
    archive_fallback_api: str = "https://uapis.cn/api/v1/social/bilibili"
    subtitle_langs: tuple[str, ...] = ("zh-Hans", "zh", "ai-zh", "en")
    subtitle_secondary_langs: tuple[str, ...] = ("en", "en-US", "en-GB")
    subtitle_dual_enabled: bool = True
    comment_limit: int = 12
    comment_reply_limit: int = 3
    comment_filter_ads: bool = True
    include_pinned_comment: bool = True
    frame_height: int = 480
    frame_max_mb: float = 3.0
    frame_count: int = 12
    note_ttl_hours: int = 168
    note_max_entries: int = 500
    transcript_ttl_hours: int = 168
    transcript_max_entries: int = 200
    dynamic_default_count: int = 5
    dynamic_max_count: int = 10
    dynamic_cache_ttl_minutes: int = 15
    dynamic_cache_max_entries: int = 200
    dynamic_include_stats: bool = True
    dynamic_include_forward: bool = True
    dynamic_include_comments: bool = True
    dynamic_comment_limit: int = 3
    dynamic_comment_max_items: int = 3
    dynamic_ocr_enabled: bool = True
    dynamic_ocr_max_images: int = 4
    dynamic_max_chars: int = 2000
    ocr_engine: str = "auto"
    ocr_use_gpu: str = "auto"
    ocr_min_confidence: float = 0.6

    @classmethod
    def from_env(cls) -> "EyesConfig":
        """Build configuration from standard ``BILIBILI_EYES_*`` environment variables."""

        def _bool(name: str, default: bool) -> bool:
            raw = os.environ.get(name)
            if raw is None or raw == "":
                return default
            return raw.strip().lower() in ("1", "true", "yes", "on")

        def _int(name: str, default: int) -> int:
            raw = os.environ.get(name)
            if not raw:
                return default
            try:
                return int(raw.strip())
            except Exception:
                return default

        def _float(name: str, default: float) -> float:
            raw = os.environ.get(name)
            if not raw:
                return default
            try:
                return float(raw.strip())
            except Exception:
                return default

        sess = str(
            os.environ.get("BILIBILI_SESSDATA")
            or os.environ.get("BILIBILI_EYES_SESSDATA")
            or ""
        ).strip()
        return cls(
            data_dir=default_data_dir(),
            sessdata=sess,
            user_agent=str(os.environ.get("BILIBILI_EYES_USER_AGENT") or "").strip(),
            request_timeout=_int("BILIBILI_EYES_TIMEOUT", 20),
            request_interval=_float("BILIBILI_EYES_INTERVAL", 0.8),
            archive_fallback_enabled=_bool("BILIBILI_EYES_ARCHIVE_FALLBACK", True),
            dynamic_ocr_enabled=_bool("BILIBILI_EYES_DYNAMIC_OCR", True),
            dynamic_include_comments=_bool("BILIBILI_EYES_DYNAMIC_COMMENTS", True),
            ocr_engine=str(os.environ.get("BILIBILI_EYES_OCR_ENGINE") or "auto"),
            ocr_use_gpu=str(os.environ.get("BILIBILI_EYES_OCR_GPU") or "auto"),
        )


@runtime_checkable
class LlmPort(Protocol):
    """Optional host-supplied multimodal/text generation port."""

    async def generate(
        self,
        prompt: str,
        *,
        system_prompt: str = "",
        image_paths: Sequence[str] = (),
        timeout: int = 120,
    ) -> str:
        ...


@runtime_checkable
class SttPort(Protocol):
    """Optional host-supplied speech-to-text port."""

    async def transcribe(self, audio_path: str, *, timeout: int = 120) -> str:
        ...


class LlmPortContextAdapter:
    """Adapt ``LlmPort`` to the duck-typed ``context.llm_generate(...)`` expected by legacy helpers."""

    def __init__(self, port: LlmPort) -> None:
        self._port = port

    async def llm_generate(
        self,
        *,
        chat_provider_id: str = "",
        prompt: str = "",
        image_urls: Sequence[str] = (),
        system_prompt: str = "",
        request_max_retries: int = 1,
    ):
        del chat_provider_id, request_max_retries
        text = await self._port.generate(
            prompt,
            system_prompt=system_prompt,
            image_paths=tuple(image_urls or ()),
        )

        class _Resp:
            completion_text = str(text or "")

        return _Resp()
