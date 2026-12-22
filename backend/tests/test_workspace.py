"""Run the two ingestion workers, FastAPI routes and database together in a disposable workspace."""

import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app


class WorkspaceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.settings = Settings(
            _env_file=None, data_dir=Path(tmp.name), log_level="WARNING",
            llm_provider="none", embedding_provider="hash", vector_store="sqlite",
            search_provider="none", wiki_enabled=True, rerank_model="",
        )
        self.enterContext(patch("app.main.get_settings", return_value=self.settings))
        self.client = self.enterContext(TestClient(app))
        self.project = self.request("POST", "projects", json={"name": "湿地研究", "template": "研究型"})["item"]["id"]

    def request(self, method, path, **kwargs):
        if path.startswith("wiki/"):
            kwargs.setdefault("params", {}).setdefault("project", self.project)
        result = self.client.request(method, "/api/" + path, **kwargs)
        self.assertTrue(result.is_success, result.text[:400])
        return result.json()

    def wait_for(self, path, is_ready):
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            result = self.request("GET", path)
            if is_ready(result):
                return result
            time.sleep(0.1)
        self.fail(f"Timed out at {path}: {str(result)[:500]}")

    def test_upload_query_research_and_reopen(self):
        topic = "滨水湿地"
        content = "滨水湿地有助于调节微气候和改善城市河流水质。监测湿地需要定期记录植被覆盖率和鸟类活动。"
        self.request(
            "POST", "uploads", data={"project_id": self.project},
            files={"files": ("调查.md", content.encode(), "text/markdown")},
        )
        queue = self.wait_for(
            "wiki/queue",
            lambda response: response["items"] and response["items"][0]["status"] in {"done", "error"},
        )
        self.assertEqual(queue["items"][0]["status"], "done")
        self.request("POST", "wiki/sources/import")
        self.assertEqual(len(self.request("GET", "wiki/sources")["items"]), 1)
        self.assertTrue(self.request("GET", "wiki/graph")["nodes"])
        self.assertEqual(self.request("GET", "wiki/lint")["stats"]["errors"], 0)

        question = {"projectId": self.project, "question": topic}
        reply = self.request("POST", "chat", json=question)["item"]
        self.assertTrue(reply["sources"])
        self.request("POST", "chat", json={**question, "threadId": reply["threadId"]})
        threads = self.request("GET", "conversations", params={"project_id": self.project})["items"]
        self.assertEqual([turn["threadId"] for turn in threads], [reply["threadId"]] * 2)

        wiki_reply = self.request("POST", "wiki/chat", json={"question": topic, "mode": "sources"})
        citations = wiki_reply["citations"]
        self.assertTrue(citations)
        self.assertTrue(all(item["path"].startswith("raw/sources/") for item in citations))
        self.request("POST", "wiki/chat/save", json={
            "question": topic, "answer": wiki_reply["message"]["content"], "citations": citations,
        })
        task = self.request("POST", "wiki/research", json={"topic": topic, "scope": "local"})["item"]
        result = self.wait_for(
            "wiki/research/" + task["id"], lambda response: response["item"]["status"] != "running",
        )["item"]
        self.assertEqual(result["status"], "completed", result.get("error"))
        self.assertTrue(result["sources"])
        path = result["pagePath"]
        page = self.request("GET", "wiki/page", params={"file": path})
        self.assertEqual(page["meta"]["title"], topic)
        self.assertFalse(self.request("GET", "wiki/sources", params={"project": "default"})["items"])
        self.request("DELETE", "conversations/" + reply["threadId"], params={"project_id": self.project})
        self.assertFalse(self.request("GET", "conversations", params={"project_id": self.project})["items"])
