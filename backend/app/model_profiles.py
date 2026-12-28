"""Project-scoped Chat Completions connections. Credentials never enter the Wiki tree."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, SecretStr

from .config import Settings
from .wiki.store import WikiWorkspace, sanitize_project_id

# Suggestions are intentionally independent of access: providers may restrict accounts or rename models.
PROVIDERS = [
    {"id": "system", "name": "跟随后端", "hint": "沿用服务器环境配置，适合已在后端部署模型的项目。"},
    {"id": "none", "name": "本地抽取", "hint": "不调用大语言模型。按关键词提取原文和概念，保留引用。"},
    {"id": "deepseek", "name": "DeepSeek", "url": "https://api.deepseek.com",
     "hint": "适合中文问答和研究。使用 DeepSeek 开放平台的 API 密钥。",
     "docs": "https://api-docs.deepseek.com/quick_start/pricing",
     "models": [["deepseek-flash", "日常问答、批量整理"], ["deepseek-v4-pro", "复杂问题、跨来源综合"]]},
    {"id": "qwen", "name": "通义千问", "url": "", "editable": True,
     "hint": "填写阿里云百炼工作空间的兼容地址，地域需与密钥一致。",
     "docs": "https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope",
     "models": [["qwen-plus", "中文文档、通用问答"]]},
    {"id": "openai", "name": "OpenAI", "url": "https://api.openai.com/v1",
     "hint": "使用 OpenAI API 项目的密钥。请确认该项目有对应模型的访问权限。",
     "docs": "https://developers.openai.com/api/docs/models",
     "models": [["gpt-4.1-mini", "日常问答、批量编译"], ["gpt-4.1", "多文档分析、结构化输出"]]},
    {"id": "anthropic", "name": "Anthropic", "url": "https://api.anthropic.com/v1",
     "hint": "通过 Claude 的 OpenAI 兼容接口调用，使用 Anthropic API 密钥。",
     "docs": "https://platform.claude.com/docs/en/about-claude/models/overview",
     "models": [["claude-sonnet-5-6", "长文分析、研究写作"], ["claude-haiku-5-5", "快速摘要、信息提取"]]},
    {"id": "gemini", "name": "Google Gemini", "url": "https://generativelanguage.googleapis.com/v1beta/openai",
     "hint": "使用 Gemini API 密钥，通过 Google 的 OpenAI 兼容接口调用。",
     "docs": "https://ai.google.dev/gemini-api/docs/openai",
     "models": [["gemini-helium", "跨文档综合"], ["gemini-4-neon", "快速问答"]]},
    {"id": "ollama", "name": "Ollama", "url": "http://127.0.0.1:11434/v1", "editable": True,
     "hint": "先在后端所在主机启动 Ollama 并下载模型。可读取本机已安装的模型。",
     "docs": "https://docs.ollama.com/openai",
     "models": [["qwen3:8b", "本地中文问答"], ["gpt-oss:20b", "本地推理，需更多内存"]]},
    {"id": "custom", "name": "自定义兼容服务", "url": "", "editable": True,
     "hint": "适用于 vLLM、LM Studio 或兼容 OpenAI Chat Completions 的网关。请填写实际部署的模型 ID。"},
]
BY_ID = {provider["id"]: provider for provider in PROVIDERS}
ROLES = ("chatModel", "ingestModel", "researchModel")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


class ProfileInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    provider: str = Field(max_length=30)
    baseUrl: str = Field(default="", max_length=500)
    model: str = Field(default="", max_length=160)
    chatModel: str = Field(default="", max_length=160)
    ingestModel: str = Field(default="", max_length=160)
    researchModel: str = Field(default="", max_length=160)
    timeoutSeconds: int | None = Field(default=None, ge=10, le=900)
    apiKey: SecretStr | None = None
    keepKey: bool = False


def profile_path(settings: Settings, project_id: str) -> Path:
    return settings.data_path / "model-profiles" / (sanitize_project_id(project_id) + ".json")


def read_profile(settings: Settings, workspace: WikiWorkspace) -> dict[str, Any]:
    try:
        return json.loads(profile_path(settings, workspace.project_id).read_text(encoding="utf-8"))
    except FileNotFoundError:
        legacy = workspace.settings()
        return {"provider": "system", **{name: legacy.get(name, "") for name in ROLES}}


def public_profile(profile: dict[str, Any]) -> dict[str, Any]:
    return {
        **{key: profile.get(key) or "" for key in ("provider", "baseUrl", "model", *ROLES)},
        "timeoutSeconds": profile.get("timeoutSeconds"),
        "hasKey": bool(profile.get("apiKey")),
    }


def check_endpoint(url: str, provider: str) -> None:
    parsed = urlsplit(url)
    if (not parsed.hostname or parsed.username is not None or parsed.password is not None
            or parsed.query or parsed.fragment or "\\" in url or any(c.isspace() for c in url)
            or parsed.port == 0 or parsed.path.endswith(("/chat/completions", "/models"))):
        raise ValueError("请填写基础地址，不含凭据、查询参数、/models 或 /chat/completions。")
    local = parsed.hostname in LOCAL_HOSTS
    if parsed.scheme != "https" and not (local and parsed.scheme == "http"):
        raise ValueError("远程服务请使用 HTTPS。本机服务可用 http://127.0.0.1:端口/v1。")
    if provider == "qwen" and not parsed.hostname.endswith((".aliyuncs.com", ".aliyun.com")):
        raise ValueError("请填写百炼的官方地址。其他网关请选择自定义兼容服务。")
    if local and (parsed.port in {8000, 8001} or parsed.path != "/v1"):
        raise ValueError("本机模型请填写独立服务的 /v1 地址，不可指向工作台。")


def prepare_profile(payload: ProfileInput, current: dict[str, Any], *, listing: bool = False) -> dict[str, Any]:
    provider = BY_ID.get(payload.provider)
    if not provider:
        raise ValueError("请选择支持的模型服务。")
    result = payload.model_dump(exclude={"apiKey", "keepKey"})
    if payload.provider in {"none", "system"}:
        result.update(baseUrl="", model="")
        if payload.provider == "none":
            return {"provider": "none"}
        return result
    url = payload.baseUrl.rstrip("/") if provider.get("editable") else provider["url"]
    if not url:
        raise ValueError("请填写服务地址。")
    check_endpoint(url, payload.provider)
    if not listing and not payload.model:
        raise ValueError("请选择或填写默认模型 ID。")
    secret = payload.apiKey.get_secret_value().strip() if payload.apiKey else ""
    if not secret and payload.keepKey:
        if (payload.provider, url) != (current.get("provider"), current.get("baseUrl")):
            raise ValueError("服务商或地址已改变，请重新输入密钥。")
        secret = current.get("apiKey", "")
    if secret and (not secret.isascii() or not secret.isprintable() or len(secret) > 4096):
        raise ValueError("密钥格式无效，请检查是否包含换行或多余字符。")
    if not secret and payload.provider not in {"ollama", "custom"}:
        raise ValueError("该服务需要 API 密钥。")
    return {**result, "baseUrl": url, "apiKey": secret}


def persist_profile(settings: Settings, workspace: WikiWorkspace, profile: dict[str, Any]) -> None:
    path = profile_path(settings, workspace.project_id)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False, encoding="utf-8") as fh:
        tmp = Path(fh.name)
        try:
            json.dump(profile, fh, ensure_ascii=False)
            fh.close()
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def resolve_profile(settings: Settings, profile: dict[str, Any], role: str) -> Settings:
    provider = profile["provider"]
    changes: dict[str, Any] = {}
    if provider == "none":
        changes.update(llm_provider="none", llm_base_url="", llm_api_key="", llm_model="")
    elif provider != "system":
        changes.update(
            llm_provider="ollama" if provider == "ollama" else "compatible",
            llm_model=profile.get("model", ""), llm_api_key=profile.get("apiKey", ""),
            llm_base_url=profile["baseUrl"],
        )
    if profile.get(role):
        changes["llm_model"] = profile[role]
    if profile.get("timeoutSeconds"):
        changes["llm_timeout_seconds"] = profile["timeoutSeconds"]
    return settings.model_copy(update=changes) if changes else settings


def project_llm(settings: Settings, workspace: WikiWorkspace, role: str) -> Settings:
    return resolve_profile(settings, read_profile(settings, workspace), role)
