"""Exercise research and the background compiler without external accounts or network access."""

import asyncio
import io
import json
import zipfile
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from app.config import Settings
from app.services.embeddings import EmbeddingService
from app.wiki.api import _stage_archive
from app.wiki.ingest import IngestService
from app.wiki.research import DeepResearchService
from app.wiki.store import workspace_for


class ResearchTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.settings = Settings(
            _env_file=None, data_dir=Path(tmp.name), search_provider="searxng",
            allow_private_urls=True, embedding_provider="hash", vector_store="sqlite",
            llm_provider="none",
        )
        self.workspace = workspace_for(self.settings, "default")
        self.workspace.ensure()
        self.worker = IngestService(self.settings, EmbeddingService(self.settings))
        self.service = DeepResearchService(self.settings, self.worker)

    async def test_search_fetch_archive_compile(self):
        requests = []

        class SearchFixture(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                requests.append(self.path)
                if self.path.startswith("/search?"):
                    mime = "application/json"
                    body = json.dumps({"results": [{
                        "url": base + "/paper", "content": "Short abstract", "title": "Wetlands",
                    }]})
                elif self.path == "/paper":
                    mime = "text/html"
                    article = "Wetland observations demonstrate the seasonal change in water storage. " * 12
                    body = f"<html><body><article><p>{article}</p></article></body></html>"
                else:
                    self.send_error(404)
                    return
                self.send_response(200)
                self.send_header("Content-Type", mime + "; charset=utf-8")
                self.end_headers()
                self.wfile.write(body.encode())

        server = ThreadingHTTPServer(("127.0.0.1", 0), SearchFixture)
        base = f"http://127.0.0.1:{server.server_port}"
        self.settings.searxng_url = base
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addAsyncCleanup(asyncio.to_thread, server.shutdown)
        await self.worker.start()
        self.addAsyncCleanup(self.worker.stop)
        task = await self.service.start(self.workspace, "Wetland observations")
        await asyncio.wait_for(self.service._tasks[task["id"]], timeout=30)
        result = self.service.get_task(self.workspace, task["id"])
        self.assertEqual(result["status"], "completed", result.get("error"))
        self.assertGreater(len(result["queries"]), 1)
        self.assertEqual(requests.count("/paper"), 1)
        self.assertIn(base + "/paper", self.workspace.read_text(result["pagePath"]))
        source, = result["archivedSources"]
        self.assertIn("water storage", self.workspace.read_text(source))
        for _ in range(200):
            entry, = self.workspace.queue()
            if entry["status"] not in {"queued", "running"}:
                break
            await asyncio.sleep(0.05)
        self.assertEqual(entry["status"], "done", entry.get("error"))
        self.assertTrue(any(p.startswith("wiki/sources/") for p in entry["pagesWritten"]))

    async def test_cancel_before_research_starts(self):
        task = await self.service.start(self.workspace, "Wetland observations")
        self.assertTrue(self.service.cancel(self.workspace, task["id"]))
        await self.service._tasks[task["id"]]
        result = self.service.get_task(self.workspace, task["id"])
        self.assertEqual(result["status"], "cancelled")
        self.assertFalse(result["pagePath"])
        self.assertFalse(self.workspace.queue())

    def test_recompile_shared_concept(self):
        path = "wiki/concepts/wetlands.md"
        for name, observation in [("one.md", "First"), ("two.md", "Second"), ("two.md", "Updated")]:
            self.workspace.write_text("raw/sources/" + name, observation)
            self.worker._commit(self.workspace, name, [
                {"path": path, "content": "# wetlands\n\n" + observation},
                {"path": "wiki/sources/" + name, "content": observation},
            ])
        record = self.workspace.page_record(path)
        self.assertEqual(record.sources, ["one.md", "two.md"])
        self.assertIn("First", record.body)
        self.assertIn("Updated", record.body)
        self.assertNotIn("Second", record.body)
        self.workspace.delete_source("raw/sources/two.md")
        record = self.workspace.page_record(path)
        self.assertEqual(record.sources, ["one.md"])
        self.assertNotIn("Updated", record.body)

    def test_archive_does_not_restart_foreign_jobs(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("schema.md", "# Wiki")
            archive.writestr("wiki/index.md", "# Index")
            archive.writestr(".llm-wiki/queue.json", '[{"projectId":"old","status":"running"}]')
        staging = self.settings.data_path / "stage"
        with zipfile.ZipFile(buffer) as archive:
            _stage_archive(archive, staging, "new")
        job, = json.loads((staging / ".llm-wiki/queue.json").read_text())
        self.assertEqual(job["projectId"], "new")
        self.assertEqual(job["status"], "error")
