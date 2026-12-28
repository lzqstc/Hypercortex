"""Run the two ingestion workers, FastAPI routes and database together in a disposable workspace."""

import io
import json
import tempfile
import zipfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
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

    def test_project_models_are_isolated_and_not_exported(self):
        secret = "dummy-test-credential"
        draft = {"provider": "custom", "model": "main", "baseUrl": "https://example.org/v1", "apiKey": secret}
        result = self.request("PUT", "wiki/models", json=draft)
        self.assertTrue(result["profile"]["hasKey"])
        self.assertNotIn(secret, str(result))
        self.assertNotIn(secret, str(self.request("GET", "wiki/models")))
        other = self.request("GET", "wiki/models", params={"project": "default"})
        self.assertFalse(other["profile"]["hasKey"])
        url = "/api/wiki/models?project=" + self.project
        invalid = self.client.put(url, json={**draft, "timeoutSeconds": 1})
        self.assertEqual(invalid.status_code, 422)
        self.assertNotIn(secret, invalid.text)
        changed = {**draft, "baseUrl": "https://other.example.org/v1", "apiKey": "", "keepKey": True}
        self.assertEqual(self.client.put(url, json=changed).status_code, 400)
        self.assertEqual(self.client.put(url, json=draft, headers={"origin": "https://elsewhere.test"}).status_code, 403)
        self.request("PUT", "wiki/models", json={**draft, "apiKey": "", "keepKey": True, "model": "updated"})
        exported = self.client.get("/api/wiki/export", params={"project": self.project})
        with zipfile.ZipFile(io.BytesIO(exported.content)) as archive:
            for name in archive.namelist():
                self.assertNotIn(secret.encode(), archive.read(name))
        self.request("PUT", "wiki/models", json={"provider": "none"})
        self.assertFalse(self.request("GET", "wiki/models")["profile"]["hasKey"])

    def test_model_listing_probes_and_per_task_dispatch(self):
        requests = []

        def provider(_transport, request):
            self.assertEqual(request.headers["Authorization"], "Bearer test-token")
            if request.url.path == "/v1/models":
                return httpx.Response(200, json={"data": [{"id": "chat-a"}, {"id": "chat-a"}, {"id": "compile-b"}]})
            self.assertEqual(request.url.path, "/v1/chat/completions")
            payload = json.loads(request.content)
            name = payload["model"]
            if name == "forbidden":
                return httpx.Response(401, text="private service response")
            requests.append((name, request.extensions["timeout"]["read"]))
            content = "滨水湿地有助于改善河流水质 [1]"
            if name == "compile-b":
                content = "---FILE: wiki/concepts/湿地.md---\n# 湿地\n\n湿地是重要的生态系统。\n---END FILE---"
            return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

        self.enterContext(patch.object(httpx.HTTPTransport, "handle_request", provider))
        config = {
            "provider": "custom", "baseUrl": "https://example.org/v1", "apiKey": "test-token",
            "model": "chat-a", "chatModel": "chat-a", "ingestModel": "compile-b",
            "researchModel": "research-c", "timeoutSeconds": 77,
        }
        listing = self.request("POST", "wiki/models/list", json=config)
        self.assertEqual(listing["items"], ["chat-a", "compile-b"])
        probe = self.request("POST", "wiki/models/test", json=config)
        self.assertEqual(len(probe["items"]), 3)
        self.assertTrue(all(item["ok"] for item in probe["items"]))
        self.assertEqual(self.request("GET", "wiki/models")["profile"]["provider"], "system")
        denied = self.request("POST", "wiki/models/test", json={**config, "model": "forbidden"})
        self.assertFalse(denied["items"][0]["ok"])
        self.assertNotIn("private service response", str(denied))

        requests.clear()
        self.request("PUT", "wiki/models", json=config)
        topic = "滨水湿地"
        content = "滨水湿地有助于改善城市河流水质。滨水湿地需要定期观测水质、植物生长情况并记录水位的变化。"
        self.request("POST", "uploads", data={"project_id": self.project},
                     files={"files": ("研究.md", content.encode(), "text/markdown")})
        queue = self.wait_for("wiki/queue", lambda r: r["items"] and r["items"][0]["status"] in {"done", "error"})
        self.assertEqual(queue["items"][0]["status"], "done")
        self.assertIn("wiki/concepts/湿地.md", queue["items"][0]["pagesWritten"])
        rag = self.request("POST", "chat", json={"projectId": self.project, "question": topic})["item"]
        self.assertEqual(rag["model"], "chat-a")
        wiki = self.request("POST", "wiki/chat", json={"question": topic, "mode": "sources"})
        self.assertEqual(wiki["message"]["model"], "chat-a")
        task = self.request("POST", "wiki/research", json={"topic": topic, "scope": "local"})["item"]
        result = self.wait_for("wiki/research/" + task["id"], lambda r: r["item"]["status"] != "running")
        self.assertEqual(result["item"]["status"], "completed")
        self.assertEqual(requests, [("compile-b", 77)] * 2 + [("chat-a", 77)] * 2 + [("research-c", 77)])
