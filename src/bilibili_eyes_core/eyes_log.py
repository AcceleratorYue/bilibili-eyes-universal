"""Host-agnostic logger for bilibili_eyes_core.

The universal core intentionally never imports chat-bot host loggers (such as
``astrbot.api.logger``) because hosts may attach ``stdout`` handlers that
corrupt MCP stdio JSON-RPC framing or JSON-stdout CLI pipelines. Host adapters
can attach their own handlers to ``logging.getLogger("bilibili_eyes")``.
"""

from __future__ import annotations

import logging

logger = logging.getLogger("bilibili_eyes")
