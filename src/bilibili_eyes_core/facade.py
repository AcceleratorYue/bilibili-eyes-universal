"""Host-agnostic business facade over bilibili_eyes_core.

Every heavy dependency (Pillow, imageio-ffmpeg, RapidOCR/ONNX, qrcode) is
imported lazily inside the method that actually uses it so that MCP stdio
probe processes and lightweight text-only hosts start instantaneously.
"""

from __future__ import annotations

import asyncio
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from . import eyes_auth as auth
from . import eyes_cache as cache_mod
from . import eyes_client as bc
from . import eyes_dynamic as ed
from . import eyes_tasks as ets
from . import eyes_transcript as et
from .eyes_log import logger
from .ports import EyesConfig, LlmPort, LlmPortContextAdapter

LOG = "[bilibili-eyes]"


class BilibiliEyesFacade:
    """Unified, framework-independent API for videos, UP profiles, dynamics, cache, auth, and tasks."""

    def __init__(
        self,
        config: EyesConfig | None = None,
        *,
        llm: LlmPort | None = None,
        max_workers: int = 4,
    ) -> None:
        self.config = config or EyesConfig.from_env()
        self.config.data_dir = Path(self.config.data_dir)
        self.config.data_dir.mkdir(parents=True, exist_ok=True)
        self._llm = llm
        self._executor = ThreadPoolExecutor(
            max_workers=max(1, int(max_workers)),
            thread_name_prefix="bili-eyes-core",
        )
        self._credentials = auth.CredentialManager(self.config.data_dir)
        self._qr_login = auth.BiliQrLoginService(timeout=max(5, self.config.request_timeout))
        self._tasks = ets.TaskStore(self.config.data_dir / "tasks")
        self._notes = cache_mod.NoteCache(
            self.config.data_dir / "notes",
            ttl_hours=self.config.note_ttl_hours,
            max_entries=self.config.note_max_entries,
            version="6",
        )
        self._transcripts = et.TranscriptStore(
            self.config.data_dir / "transcripts",
            ttl_hours=self.config.transcript_ttl_hours,
            max_entries=self.config.transcript_max_entries,
        )
        self._dynamics = cache_mod.DynamicCache(
            self.config.data_dir / "dynamics",
            ttl_minutes=self.config.dynamic_cache_ttl_minutes,
            max_entries=self.config.dynamic_cache_max_entries,
        )
        self._cooldowns: dict[str, float] = {}
        self._running_jobs: dict[str, asyncio.Task] = {}

    def close(self) -> None:
        for task in list(self._running_jobs.values()):
            task.cancel()
        self._running_jobs.clear()
        self._executor.shutdown(wait=False, cancel_futures=True)

    async def _run(self, func, *args, **kwargs):
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(
            self._executor, lambda: func(*args, **kwargs)
        )

    def _effective_sessdata(self) -> str:
        # Priority: QR/saved credentials.json > explicit config/env sessdata > guest
        self._credentials.reload()
        return self._credentials.get_sessdata() or str(self.config.sessdata or "").strip()

    def _client(self) -> bc.BiliClient:
        return bc.BiliClient(
            sessdata=self._effective_sessdata(),
            user_agent=self.config.user_agent,
            timeout=self.config.request_timeout,
            interval=self.config.request_interval,
            archive_fallback_enabled=self.config.archive_fallback_enabled,
            archive_fallback_api=self.config.archive_fallback_api,
        )

    # ------------------------------------------------------------------ #
    # Status / auth / cache overview
    # ------------------------------------------------------------------ #

    def login_summary(self) -> dict[str, Any]:
        self._credentials.reload()
        qr_sess = self._credentials.get_sessdata()
        cfg_sess = str(self.config.sessdata or "").strip()
        source = "credentials" if qr_sess else ("env" if cfg_sess else "guest")
        sess = qr_sess or cfg_sess
        return {
            "logged_in": bool(sess),
            "source": source,
            "sessdata_tail": f"…{sess[-4:]}" if len(sess) > 4 else "",
            "data_dir": str(self.config.data_dir),
        }

    async def check_login(self) -> dict[str, Any]:
        summary = self.login_summary()
        if not summary["logged_in"]:
            return {**summary, "is_login": False, "uid": 0, "uname": "", "message": "未配置登录态（游客模式）"}
        client = self._client()
        try:
            status = await self._run(client.check_login)
            return {
                **summary,
                "is_login": bool(status.is_login),
                "uid": int(status.uid),
                "uname": str(status.uname),
                "message": str(status.message),
            }
        except bc.BiliError as exc:
            return {**summary, "is_login": False, "uid": 0, "uname": "", "error": exc.reason, "message": exc.detail}

    async def status_overview(self, *, verify_login: bool = False) -> dict[str, Any]:
        login = await self.check_login() if verify_login else self.login_summary()
        notes = self._notes.list_records(limit=500)
        transcripts = self._transcripts.list_records(limit=500)
        dyn_count = len(list(self._dynamics.directory.glob("*.json"))) if self._dynamics.directory.is_dir() else 0
        task_counts = self._tasks.counts()
        return {
            "data_dir": str(self.config.data_dir),
            "login": login,
            "cache": {
                "notes": len(notes),
                "transcripts": len(transcripts),
                "dynamics": dyn_count,
            },
            "tasks": task_counts,
            "capabilities": self.probe_capabilities(),
        }

    @staticmethod
    def probe_capabilities() -> dict[str, bool]:
        def _has(mod: str) -> bool:
            try:
                __import__(mod)
                return True
            except Exception:
                return False

        return {
            "core": True,
            "mcp": _has("mcp"),
            "pillow": _has("PIL"),
            "ffmpeg": _has("imageio_ffmpeg"),
            "ocr": _has("rapidocr_onnxruntime"),
            "qrcode": _has("qrcode"),
        }

    # ------------------------------------------------------------------ #
    # UP profile
    # ------------------------------------------------------------------ #

    async def resolve_up(self, query: str) -> tuple[bc.UpInfo | None, list[bc.UpInfo]]:
        """Resolve UP name / UID / space URL into ``(profile, candidates)``."""
        text = bc.normalize_up_query(str(query or ""))
        if not text:
            return None, []
        client = self._client()
        if text.isdigit():
            return await self._run(client.get_up_profile, int(text)), []
        spaces = bc.extract_space_refs(text)
        if spaces:
            return await self._run(client.get_up_profile, int(spaces[0])), []
        results = await self._run(client.search_up, text, 5, True)
        if not results:
            # Fallback to fuzzy search if exact match returns empty
            results = await self._run(client.search_up, text, 5, False)
        if not results:
            return None, []
        if len(results) == 1:
            try:
                return await self._run(client.get_up_profile, results[0].uid), []
            except Exception:
                return results[0], []
        return None, results

    async def get_up_profile(self, query: str) -> dict[str, Any]:
        try:
            info, candidates = await self.resolve_up(query)
        except bc.BiliError as exc:
            return {"ok": False, "error": exc.reason, "message": exc.detail}
        if candidates:
            return {
                "ok": False,
                "error": "candidates",
                "candidates": [
                    {
                        "uid": c.uid,
                        "name": c.name,
                        "fans": c.fans,
                        "level": c.level,
                        "sign": c.sign,
                    }
                    for c in candidates
                ],
                "message": "找到多个可能的 UP 主，请提供 UID 或更精确的名称。",
            }
        if info is None:
            return {"ok": False, "error": "not_found", "message": "未找到该 UP 主。"}
        return {
            "ok": True,
            "uid": info.uid,
            "name": info.name,
            "sign": info.sign,
            "level": info.level,
            "fans": info.fans,
            "archive_count": info.archive_count,
            "archive_source": info.archive_source,
            "archives": list(info.archives),
        }

    # ------------------------------------------------------------------ #
    # Space dynamics & single dynamic detail (with comments, OCR, filter)
    # ------------------------------------------------------------------ #

    async def _fetch_dynamic_page(self, uid: int, page_no: int) -> ed.DynamicPage:
        key = str(int(uid))
        if self._cooldowns.get(key, 0.0) > time.time():
            raise bc.BiliError("rate_limited", "动态接口风控冷却中，请稍后再试")
        client = self._client()
        page_no = max(1, min(5, int(page_no or 1)))
        offset = ""
        last_page: ed.DynamicPage | None = None
        for current in range(1, page_no + 1):
            cached = self._dynamics.get(int(uid), current)
            page = ed.page_from_payload(cached) if cached else None
            if page is None:
                try:
                    raw = await self._run(client.get_space_dynamics, int(uid), offset, current)
                except bc.BiliError as exc:
                    if exc.reason == "rate_limited":
                        self._cooldowns[key] = time.time() + 60
                    raise
                page = ed.parse_dynamic_page(raw, uid=int(uid))
                self._dynamics.set(int(uid), current, ed.page_to_payload(page))
            last_page = page
            if current >= page_no:
                return page
            offset = page.offset
            if not page.has_more or not offset:
                return page
        return last_page or ed.DynamicPage(uid=int(uid))

    async def _enrich_dynamic(
        self,
        page: ed.DynamicPage,
        target_items: list[ed.DynamicItem],
        *,
        page_no: int,
        include_comments: bool,
        include_ocr: bool,
        include_images: bool,
    ) -> list[Path]:
        client = self._client()
        changed = False
        collected_images: list[Path] = []

        # 1) Images (for OCR and/or returning as MCP ImageContent)
        ocr_budget = max(0, self.config.dynamic_ocr_max_images) if include_ocr else 0
        img_budget = max(ocr_budget, 4 if include_images else 0)
        if img_budget > 0:
            suffix = "@1080w.webp" if ocr_budget > 0 else "@480w_300h_1c.webp"
            ocr_paths: list[str] = []
            ocr_owners: list[ed.DynamicItem] = []
            left = img_budget
            for item in target_items:
                if not item.images:
                    continue
                for idx, img in enumerate(item.images):
                    if left <= 0:
                        break
                    try:
                        raw = await self._run(client.fetch_image, img.url, 3 * 1024 * 1024, suffix=suffix)
                    except Exception as exc:
                        logger.info(f"{LOG} dynamic image download failed: {exc}")
                        continue
                    if not raw:
                        continue
                    ext = ".png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else (".webp" if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP" else ".jpg")
                    path = self._dynamics.images_dir / f"{item.dynamic_id or 'dyn'}_{idx}{ext}"
                    try:
                        path.write_bytes(raw)
                    except Exception:
                        continue
                    collected_images.append(path)
                    if include_ocr and not item.ocr_texts and len(ocr_paths) < ocr_budget:
                        ocr_paths.append(str(path))
                        ocr_owners.append(item)
                    left -= 1
                if left <= 0:
                    break

            if ocr_paths:
                try:
                    texts = await self._run(
                        ed.ocr_images,
                        ocr_paths,
                        engine_name=self.config.ocr_engine,
                        use_gpu=self.config.ocr_use_gpu,
                        min_confidence=self.config.ocr_min_confidence,
                    )
                    for owner, txt in zip(ocr_owners, texts):
                        cleaned = str(txt or "").strip()
                        if cleaned and cleaned not in owner.ocr_texts:
                            owner.ocr_texts.append(cleaned)
                            changed = True
                except Exception as exc:
                    logger.info(f"{LOG} dynamic OCR failed: {exc}")

        # 2) Comments
        if include_comments:
            limit = max(1, min(10, self.config.dynamic_comment_limit))
            max_items = max(1, min(10, self.config.dynamic_comment_max_items))
            for item in target_items[:max_items]:
                if item.top_comments or item.comment_type <= 0 or not item.comment_id:
                    continue
                if item.comment == 0 and page_no > 0:
                    continue
                try:
                    rows = await self._run(
                        client.get_dynamic_comments,
                        int(item.comment_type),
                        str(item.comment_id),
                        limit=limit,
                        reply_limit=1,
                        filter_ads=self.config.comment_filter_ads,
                        include_pinned=self.config.include_pinned_comment,
                        up_uid=int(item.author_uid or page.uid or 0),
                    )
                except Exception as exc:
                    logger.info(f"{LOG} dynamic comments failed id={item.dynamic_id}: {exc}")
                    continue
                if rows:
                    item.top_comments = [
                        {
                            "uname": c.uname,
                            "content": c.content,
                            "like": c.like,
                            "pinned": bool(c.pinned),
                            "role": c.role,
                        }
                        for c in rows[:limit]
                    ]
                    changed = True

        # 3) Optional LLM image captioning (only when host supplied an LlmPort)
        if self._llm is not None and collected_images:
            cap_owners = [it for it in target_items if it.images and not it.captions][:2]
            if cap_owners:
                adapter = LlmPortContextAdapter(self._llm)
                try:
                    caps = await ed.describe_images(
                        adapter, "port", [str(p) for p in collected_images[:4]], timeout=45
                    )
                    for idx, cap in enumerate(caps):
                        if cap and idx < len(cap_owners):
                            cap_owners[idx].captions.append(cap)
                            changed = True
                except Exception:
                    pass

        if changed and page_no > 0 and page.uid:
            self._dynamics.set(page.uid, page_no, ed.page_to_payload(page))
        return collected_images

    async def get_dynamics(
        self,
        query: str,
        *,
        count: int | None = None,
        page_no: int = 1,
        kind: str = "all",
        comments: bool | None = None,
        ocr: bool | None = None,
        include_images: bool = False,
    ) -> dict[str, Any]:
        text = str(query or "").strip()
        if not text:
            return {"ok": False, "error": "empty", "message": "请提供 UP 名称、UID、空间链接或动态链接。"}

        max_count = max(1, self.config.dynamic_max_count)
        limit = max(1, min(max_count, int(count or self.config.dynamic_default_count)))
        normalized_kind = ed.normalize_kind_filter(kind)
        want_comments = self.config.dynamic_include_comments if comments is None else bool(comments)
        want_ocr = self.config.dynamic_ocr_enabled if ocr is None else bool(ocr)

        dynamic_id = ed.extract_dynamic_id(text)
        if dynamic_id:
            client = self._client()
            try:
                raw = await self._run(client.get_dynamic_detail, dynamic_id)
            except bc.BiliError as exc:
                return {"ok": False, "error": exc.reason, "message": exc.detail}
            item = ed.parse_dynamic_item(raw)
            if item is None:
                return {"ok": False, "error": "empty", "message": "该动态无可读内容。"}
            page = ed.DynamicPage(uid=item.author_uid, items=[item], has_more=False, total=1)
            image_paths = await self._enrich_dynamic(
                page,
                [item],
                page_no=0,
                include_comments=want_comments,
                include_ocr=want_ocr,
                include_images=include_images,
            )
            digest = ed.format_digest(
                page,
                name=item.author or "该 UP",
                count=1,
                include_stats=self.config.dynamic_include_stats,
                include_forward=self.config.dynamic_include_forward,
                include_comments=want_comments,
                max_chars=self.config.dynamic_max_chars,
            )
            return {
                "ok": True,
                "kind": "detail",
                "uid": item.author_uid,
                "name": item.author,
                "digest": digest,
                "items": [ed.item_to_dict(item)],
                "image_paths": [str(p) for p in image_paths] if include_images else [],
            }

        try:
            info, candidates = await self.resolve_up(text)
        except bc.BiliError as exc:
            return {"ok": False, "error": exc.reason, "message": exc.detail}
        if candidates:
            return {
                "ok": False,
                "error": "candidates",
                "candidates": [{"uid": c.uid, "name": c.name, "fans": c.fans} for c in candidates],
                "message": "找到多个可能的 UP 主，请提供 UID。",
            }
        if info is None:
            return {"ok": False, "error": "not_found", "message": "未找到该 UP 主。"}

        try:
            page = await self._fetch_dynamic_page(int(info.uid), int(page_no or 1))
        except bc.BiliError as exc:
            return {"ok": False, "error": exc.reason, "message": exc.detail}
        filtered = ed.filter_items_by_kind(page.items, normalized_kind)[:limit]
        image_paths: list[Path] = []
        if filtered:
            image_paths = await self._enrich_dynamic(
                page,
                filtered,
                page_no=int(page_no or 1),
                include_comments=want_comments,
                include_ocr=want_ocr,
                include_images=include_images,
            )
        digest = ed.format_digest(
            page,
            name=info.name,
            count=limit,
            kind_filter=normalized_kind,
            include_stats=self.config.dynamic_include_stats,
            include_forward=self.config.dynamic_include_forward,
            include_comments=want_comments,
            max_chars=self.config.dynamic_max_chars,
        )
        return {
            "ok": True,
            "kind": "list",
            "filter": normalized_kind,
            "uid": info.uid,
            "name": info.name,
            "has_more": page.has_more,
            "digest": digest,
            "items": [ed.item_to_dict(it) for it in filtered],
            "image_paths": [str(p) for p in image_paths] if include_images else [],
        }

    # ------------------------------------------------------------------ #
    # Video info / transcript / frame / async watch task
    # ------------------------------------------------------------------ #

    async def collect_video_material(self, ref: str, *, page: int | None = None) -> dict[str, Any]:
        """Fetch video metadata, subtitles, comments, danmaku insights, and cache transcript."""
        client = self._client()
        try:
            video = await self._run(client.get_video, ref, page)
        except bc.BiliError as exc:
            return {"ok": False, "error": exc.reason, "message": exc.detail}

        player: dict = {}
        try:
            player = await self._run(client.get_player, video.bvid, video.cid)
        except Exception as exc:
            logger.info(f"{LOG} player info failed {video.bvid}: {exc}")

        tracks = []
        try:
            tracks = await self._run(
                client.get_subtitle_tracks,
                player,
                list(self.config.subtitle_langs),
                secondary_langs=list(self.config.subtitle_secondary_langs),
                dual=self.config.subtitle_dual_enabled,
            )
        except Exception as exc:
            logger.info(f"{LOG} subtitles failed {video.bvid}: {exc}")

        comments = []
        try:
            comments = await self._run(
                client.get_comments,
                video.aid,
                limit=self.config.comment_limit,
                reply_limit=self.config.comment_reply_limit,
                filter_ads=self.config.comment_filter_ads,
                include_pinned=self.config.include_pinned_comment,
                up_uid=video.up_uid,
            )
        except Exception as exc:
            logger.info(f"{LOG} comments failed {video.bvid}: {exc}")

        peaks: list[float] = []
        keywords: list[tuple[float, str]] = []
        try:
            peaks, keywords = await self._run(client.get_danmaku_insights, video.cid, video.duration)
        except Exception:
            pass

        primary_lines = tracks[0].lines if tracks else []
        if tracks:
            try:
                self._transcripts.save(
                    video.bvid,
                    video.page,
                    video.title,
                    video.duration,
                    primary_lines,
                    [],
                    official_status="ok" if primary_lines else "empty",
                    tracks=tracks,
                )
            except Exception as exc:
                logger.warning(f"{LOG} transcript cache save failed: {exc}")

        material = bc.Material(
            video=video,
            subtitles=primary_lines,
            subtitle_tracks=tracks,
            comments=comments,
            danmaku_peaks=peaks,
            danmaku_keywords=keywords,
            view_points=client.get_view_point_times(player) if player else [],
        )
        from . import eyes_subagent as sa

        prompt_digest = sa.build_material_prompt(material)
        self._notes.set(
            video.bvid,
            video.page,
            prompt_digest,
            meta={"title": video.title, "up_name": video.up_name, "mode": "material"},
        )
        return {
            "ok": True,
            "bvid": video.bvid,
            "aid": video.aid,
            "cid": video.cid,
            "page": video.page,
            "page_count": video.page_count,
            "title": video.title,
            "up_name": video.up_name,
            "up_uid": video.up_uid,
            "duration": video.duration,
            "subtitle_lines": len(primary_lines),
            "comment_count": len(comments),
            "digest": prompt_digest,
            "material": material,
        }

    async def get_transcript(
        self,
        bvid: str,
        *,
        page: int = 1,
        query: str = "",
        start: float = 0.0,
        end: float = 0.0,
        max_lines: int = 25,
    ) -> dict[str, Any]:
        doc = self._transcripts.load(bvid, page)
        if doc is None:
            collected = await self.collect_video_material(bvid, page=page)
            if not collected.get("ok"):
                return collected
            doc = self._transcripts.load(collected["bvid"], collected["page"])
        if doc is None:
            return {"ok": False, "error": "no_subtitle", "message": "该视频没有可用的官方/AI 字幕。"}
        result = et.search(doc, query=query, start=start, end=end, max_lines=max_lines)
        return {
            "ok": True,
            "bvid": doc.get("bvid") or bvid,
            "page": int(doc.get("page") or page),
            "title": str(doc.get("title") or ""),
            "text": et.format_result(doc, result),
            "match_count": len(result.get("lines") or []),
        }

    async def get_video_frame(
        self,
        bvid: str,
        time_point: str,
        *,
        page: int = 1,
    ) -> dict[str, Any]:
        stamp = bc.parse_time_point(time_point)
        if stamp is None:
            return {"ok": False, "error": "bad_time", "message": "时间点格式无效（支持 30 / 00:30 / 1:02:03）。"}
        client = self._client()
        try:
            video = await self._run(client.get_video, bvid, page)
            stream = await self._run(client.get_stream_info, video.bvid, video.cid)
        except bc.BiliError as exc:
            return {"ok": False, "error": exc.reason, "message": exc.detail}
        except Exception as exc:
            return {"ok": False, "error": "stream_error", "message": str(exc)}
        out_dir = self.config.data_dir / "frames" / f"{video.bvid}_p{video.page}"
        try:
            frames = await self._run(
                client.extract_frames,
                stream.video_url,
                [stamp],
                out_dir,
                self.config.frame_height,
                self.config.frame_max_mb,
            )
        except Exception as exc:
            return {"ok": False, "error": "ffmpeg_error", "message": str(exc)}
        if not frames:
            return {"ok": False, "error": "empty_frame", "message": "未能截取到该时间点画面。"}
        path, actual_ts = frames[0]
        return {
            "ok": True,
            "bvid": video.bvid,
            "page": video.page,
            "title": video.title,
            "timestamp": actual_ts,
            "path": str(path),
        }

    # ------------------------------------------------------------------ #
    # Async watch task dispatch / query / cancel (portable across hosts)
    # ------------------------------------------------------------------ #

    def dispatch_watch_task(self, ref: str, *, page: int | None = None, source: str = "mcp") -> dict[str, Any]:
        refs = bc.extract_video_refs(ref)
        target = refs[0] if refs else str(ref or "").strip()
        if not target:
            return {"ok": False, "error": "empty", "message": "请提供 BV 号或视频链接。"}
        record = self._tasks.create(
            kind="video",
            label=target,
            bvid=target if target.startswith("BV") else "",
            page=int(page or 1),
            source=source,
            status="queued",
            stage="排队中",
        )
        task_id = record["task_id"]

        async def _runner() -> None:
            self._tasks.update(task_id, status="running", stage="采集视频信息", started=time.time())
            try:
                res = await self.collect_video_material(target, page=page)
                if not res.get("ok"):
                    self._tasks.finish(
                        task_id,
                        status="failed",
                        stage="失败",
                        error=str(res.get("error") or "failed"),
                        reason=str(res.get("message") or ""),
                    )
                    return
                self._tasks.update(
                    task_id,
                    bvid=res["bvid"],
                    page=res["page"],
                    title=res["title"],
                    up_name=res["up_name"],
                    mode="material",
                    stage="整理完成",
                )
                digest = res["digest"]
                if self._llm is not None:
                    from . import eyes_subagent as sa

                    try:
                        digest = await sa.run_digest(
                            LlmPortContextAdapter(self._llm),
                            "port",
                            res["material"],
                            visual=False,
                        )
                        self._notes.set(
                            res["bvid"],
                            res["page"],
                            digest,
                            meta={"title": res["title"], "up_name": res["up_name"], "mode": "digest"},
                        )
                    except Exception as exc:
                        logger.info(f"{LOG} optional LLM digest failed, keeping material digest: {exc}")
                self._tasks.finish(
                    task_id,
                    status="succeeded",
                    stage="已完成",
                    note_available=True,
                    transcript_available=bool(res["subtitle_lines"] > 0),
                )
            except asyncio.CancelledError:
                self._tasks.mark_cancelled(task_id, by=source, reason="cancelled")
                raise
            except Exception as exc:
                self._tasks.finish(task_id, status="failed", stage="异常", error=type(exc).__name__, reason=str(exc))
            finally:
                self._running_jobs.pop(task_id, None)

        self._running_jobs[task_id] = asyncio.create_task(_runner())
        return {"ok": True, "task_id": task_id, "status": "queued", "label": target}

    def list_tasks(self, *, status: str = "", query: str = "", limit: int = 50) -> dict[str, Any]:
        statuses = [s.strip() for s in status.split(",") if s.strip()] or None
        rows = self._tasks.list(statuses=statuses, query=query, limit=limit)
        total = len(self._tasks.list(statuses=statuses, query=query, limit=1000))
        return {
            "ok": True,
            "rows": rows,
            "total": total,
            "counts": self._tasks.counts(),
        }

    def get_task(self, task_id: str) -> dict[str, Any]:
        rec = self._tasks.public(str(task_id or "").strip())
        if rec is None:
            return {"ok": False, "error": "not_found", "message": f"未找到任务 {task_id}"}
        note = None
        if rec.get("bvid"):
            cached = self._notes.get_record(str(rec["bvid"]), int(rec.get("page") or 1))
            if cached:
                note = cached.get("digest")
        return {"ok": True, "task": rec, "note": note}

    def cancel_task(self, task_id: str, *, reason: str = "user_cancelled", by: str = "mcp") -> dict[str, Any]:
        tid = str(task_id or "").strip()
        job = self._running_jobs.get(tid)
        if job is not None and not job.done():
            job.cancel()
        rec = self._tasks.mark_cancelled(tid, by=by, reason=reason)
        if rec is None:
            return {"ok": False, "error": "not_found", "message": f"未找到可取消的任务 {tid}"}
        return {"ok": True, "task": rec}

    def list_cache_notes(self, limit: int = 50) -> list[dict]:
        return self._notes.list_records(limit=limit)
