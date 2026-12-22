"""Portable JSON-output CLI over ``bilibili_eyes_core.BilibiliEyesFacade``.

Usable from any language/runtime (Node, Go, Rust, shell scripts, DSH Host plugin
without MCP) via ``bilibili-eyes-cli <subcommand> [options]``.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import sys
from typing import Any

from bilibili_eyes_core import BilibiliEyesFacade, EyesConfig


def _emit(payload: dict[str, Any]) -> None:
    print(json.dumps(payload, ensure_ascii=False))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Bilibili Eyes universal CLI (JSON stdout)")
    parser.add_argument("--data-dir", default="", help="Override BILIBILI_EYES_DATA_DIR")
    sub = parser.add_subparsers(dest="command", required=True)

    p_status = sub.add_parser("status", help="Show status, login mask, cache counts, and capabilities")
    p_status.add_argument("--verify-login", action="store_true")

    p_up = sub.add_parser("up", help="Fetch UP profile and recent uploads")
    p_up.add_argument("query")

    p_dyn = sub.add_parser("dynamics", help="Fetch UP dynamics or single dynamic detail")
    p_dyn.add_argument("query")
    p_dyn.add_argument("--count", type=int, default=5)
    p_dyn.add_argument("--page", type=int, default=1)
    p_dyn.add_argument("--kind", default="all")
    p_dyn.add_argument("--no-comments", action="store_true")
    p_dyn.add_argument("--no-ocr", action="store_true")
    p_dyn.add_argument("--include-images", action="store_true")

    p_vid = sub.add_parser("video", help="Fetch video info, subtitles, comments, and danmaku peaks")
    p_vid.add_argument("ref")
    p_vid.add_argument("--page", type=int, default=1)

    p_tr = sub.add_parser("transcript", help="Search or read video subtitles")
    p_tr.add_argument("bvid")
    p_tr.add_argument("--page", type=int, default=1)
    p_tr.add_argument("--query", default="")
    p_tr.add_argument("--start", type=float, default=0.0)
    p_tr.add_argument("--end", type=float, default=0.0)
    p_tr.add_argument("--max-lines", type=int, default=25)

    p_frame = sub.add_parser("frame", help="Extract one video frame to local file")
    p_frame.add_argument("bvid")
    p_frame.add_argument("time_point")
    p_frame.add_argument("--page", type=int, default=1)

    p_tasks = sub.add_parser("tasks", help="List persisted watch tasks")
    p_tasks.add_argument("--status", default="")
    p_tasks.add_argument("--query", default="")
    p_tasks.add_argument("--limit", type=int, default=50)

    p_task = sub.add_parser("task", help="Show one watch task and its note")
    p_task.add_argument("task_id")

    p_cancel = sub.add_parser("cancel", help="Cancel a watch task record")
    p_cancel.add_argument("task_id")
    p_cancel.add_argument("--reason", default="cancelled_by_cli")

    p_notes = sub.add_parser("notes", help="List cached video notes")
    p_notes.add_argument("--limit", type=int, default=50)

    return parser


async def _run(args: argparse.Namespace) -> dict[str, Any]:
    if args.data_dir:
        os.environ["BILIBILI_EYES_DATA_DIR"] = str(args.data_dir)
    eyes = BilibiliEyesFacade(EyesConfig.from_env())
    try:
        cmd = args.command
        if cmd == "status":
            return await eyes.status_overview(verify_login=args.verify_login)
        if cmd == "up":
            return await eyes.get_up_profile(args.query)
        if cmd == "dynamics":
            return await eyes.get_dynamics(
                args.query,
                count=args.count,
                page_no=args.page,
                kind=args.kind,
                comments=not args.no_comments,
                ocr=not args.no_ocr,
                include_images=args.include_images,
            )
        if cmd == "video":
            res = await eyes.collect_video_material(args.ref, page=args.page)
            res.pop("material", None)
            return res
        if cmd == "transcript":
            return await eyes.get_transcript(
                args.bvid,
                page=args.page,
                query=args.query,
                start=args.start,
                end=args.end,
                max_lines=args.max_lines,
            )
        if cmd == "frame":
            return await eyes.get_video_frame(args.bvid, args.time_point, page=args.page)
        if cmd == "tasks":
            return eyes.list_tasks(status=args.status, query=args.query, limit=args.limit)
        if cmd == "task":
            return eyes.get_task(args.task_id)
        if cmd == "cancel":
            return eyes.cancel_task(args.task_id, reason=args.reason, by="cli")
        if cmd == "notes":
            return {"ok": True, "notes": eyes.list_cache_notes(limit=args.limit)}
        return {"ok": False, "error": "unknown_command", "message": f"未知子命令：{cmd}"}
    finally:
        eyes.close()


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(stream=sys.stderr, level=logging.WARNING, force=True)
    args = build_parser().parse_args(argv)
    payload = asyncio.run(_run(args))
    _emit(payload)
    return 0 if payload.get("ok", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
