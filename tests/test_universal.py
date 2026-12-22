"""Host-agnostic tests for bilibili-eyes-universal (core, CLI, MCP server)."""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from bilibili_eyes_core import BilibiliEyesFacade, EyesConfig, LlmPortContextAdapter
from bilibili_eyes_core import eyes_client as bc
from bilibili_eyes_core import eyes_dynamic as ed
from bilibili_eyes_mcp import cli


def _sample_feed() -> dict:
    return {
        "items": [
            {
                "id_str": "1001",
                "type": "DYNAMIC_TYPE_AV",
                "basic": {"comment_type": 1, "comment_id_str": "2001"},
                "modules": {
                    "module_author": {"name": "UP甲", "mid": 7, "pub_ts": "1797000000"},
                    "module_dynamic": {
                        "major": {
                            "type": "MAJOR_TYPE_ARCHIVE",
                            "archive": {"bvid": "BV1Test00001", "title": "示例视频", "duration_text": "02:30"},
                        }
                    },
                    "module_stat": {"like": {"count": 10}, "comment": {"count": 2}, "forward": {"count": 1}},
                },
            },
            {
                "id_str": "1002",
                "type": "DYNAMIC_TYPE_DRAW",
                "basic": {"comment_type": 11, "comment_id_str": "3001"},
                "modules": {
                    "module_author": {"name": "UP甲", "mid": 7, "pub_ts": "1796900000"},
                    "module_dynamic": {
                        "major": {
                            "type": "MAJOR_TYPE_OPUS",
                            "opus": {
                                "summary": {"text": "图文公告"},
                                "pics": [{"url": "https://i0.hdslb.com/a.png", "width": 800, "height": 600}],
                            },
                        }
                    },
                    "module_stat": {"like": {"count": 5}, "comment": {"count": 1}, "forward": {"count": 0}},
                },
            },
        ],
        "offset": "",
        "has_more": False,
        "total": 2,
    }


def test_facade_dynamics_filter_comments_and_tasks() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        cfg = EyesConfig(data_dir=Path(tmp), dynamic_ocr_enabled=False, dynamic_include_comments=True)
        facade = BilibiliEyesFacade(cfg)

        class FakeClient:
            def get_up_profile(self, uid):
                return bc.UpInfo(uid=7, name="UP甲", sign="hello", level=6, fans=100, archives=["视频A"], archive_count=1)

            def get_space_dynamics(self, uid, offset="", page=1):
                return _sample_feed()

            def get_dynamic_comments(self, comment_type, comment_id, **kwargs):
                return [bc.CommentItem(uname="网友", content="前排", like=9, pinned=True, role="audience")]

        facade._client = lambda: FakeClient()

        async def run():
            st = await facade.status_overview(verify_login=False)
            assert st["capabilities"]["core"] is True
            assert st["data_dir"] == str(Path(tmp))

            up = await facade.get_up_profile("7")
            assert up["ok"] is True and up["name"] == "UP甲"

            dyn = await facade.get_dynamics("7", kind="图文", comments=True, ocr=False)
            assert dyn["ok"] is True and dyn["filter"] == "image"
            assert "筛选：图文动态" in dyn["digest"]
            assert "图文公告" in dyn["digest"]
            assert "热评：[置顶]网友: 前排（9赞）" in dyn["digest"]
            assert "BV1Test00001" not in dyn["digest"]

            # 任务创建、查询、取消
            rec = facade._tasks.create(kind="video", label="BV1Test00001", bvid="BV1Test00001", source="test", status="queued")
            tid = rec["task_id"]
            listed = facade.list_tasks(status="queued")
            assert listed["total"] == 1 and listed["rows"][0]["task_id"] == tid
            cancelled = facade.cancel_task(tid, reason="test_cancel", by="test")
            assert cancelled["ok"] is True and cancelled["task"]["status"] == "cancelled"

        asyncio.run(run())
        facade.close()


def test_llm_port_adapter() -> None:
    class FakePort:
        async def generate(self, prompt, *, system_prompt="", image_paths=(), timeout=120):
            return f"ECHO:{prompt}:{len(image_paths)}"

    adapter = LlmPortContextAdapter(FakePort())
    resp = asyncio.run(adapter.llm_generate(prompt="hi", image_urls=["a.png"]))
    assert resp.completion_text == "ECHO:hi:1"


def test_mcp_server_registers_tools() -> None:
    try:
        from bilibili_eyes_mcp.server import create_server
    except SystemExit:
        # Optional 'mcp' extra not installed in minimal test env
        return

    with tempfile.TemporaryDirectory() as tmp:
        facade = BilibiliEyesFacade(EyesConfig(data_dir=Path(tmp)))
        server = create_server(facade)
        tools = asyncio.run(server.list_tools())
        names = {t.name for t in tools}
        expected = {
            "get_status",
            "get_up_profile",
            "get_dynamics",
            "get_video_info",
            "get_transcript",
            "get_video_frame",
            "watch_video",
            "list_watch_tasks",
            "get_watch_task",
            "cancel_watch_task",
            "list_cached_notes",
        }
        assert expected <= names, expected - names
        facade.close()


def test_cli_parser_and_status() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        parser = cli.build_parser()
        args = parser.parse_args(["--data-dir", tmp, "status"])
        payload = asyncio.run(cli._run(args))
        assert payload["capabilities"]["core"] is True
        assert payload["data_dir"] == str(Path(tmp))


def test_dynamic_kind_aliases() -> None:
    assert ed.normalize_kind_filter("视频") == "video"
    assert ed.normalize_kind_filter("image") == "image"
    assert ed.normalize_kind_filter("转发") == "forward"
    assert ed.normalize_kind_filter("专栏") == "article"
    assert ed.normalize_kind_filter("unknown") == "all"


if __name__ == "__main__":
    test_dynamic_kind_aliases()
    test_llm_port_adapter()
    test_facade_dynamics_filter_comments_and_tasks()
    test_cli_parser_and_status()
    test_mcp_server_registers_tools()
    print("ALL UNIVERSAL TESTS PASSED")
