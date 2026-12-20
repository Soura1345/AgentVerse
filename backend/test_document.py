"""Run from backend with python test_document.py. No network calls."""
from pathlib import Path
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from app import document_agent as agent

app = FastAPI()
app.include_router(agent.router)
client = TestClient(app)
pdf = Path(__file__).with_name("sample.pdf").read_bytes()

def send(data, question=""):
    return client.post("/documents/analyze", files={"file": ("sample.pdf", data, "application/pdf")},
                       data={"question": question})

with patch.dict(agent.os.environ, GEMINI_API_KEY="offline"), patch.object(agent, "ChatGoogleGenerativeAI") as mock:
    mock.return_value.invoke.return_value = AIMessage(content="10 XLM [p. 2]")
    result = send(pdf, "What is the price?")
    assert result.status_code == 200, result.text
    assert result.json()["mode"] == "qa" and result.json()["pages"] == 2
    prompt = mock.return_value.invoke.call_args.args[0][1][1]
    assert "What is the price?" in prompt and "[p. 2]" in prompt and "10 XLM" in prompt
    assert send(pdf).json()["mode"] == "summary"
    assert send(b"bad file").status_code == 400
    assert send(b"x" * (agent.LIMIT + 1)).status_code == 413
    assert mock.return_value.invoke.call_count == 2
print("PASS: PDF extraction, Q&A, summary, invalid file and size limit (Gemini mocked)")

class ProviderError(Exception):
    def __init__(self, code):
        super().__init__("sensitive provider details")
        self.code = code


with patch.dict(agent.os.environ, GEMINI_API_KEY="offline", GEMINI_MODEL="main",
                GEMINI_FALLBACK_MODEL="backup"), patch.object(agent, "ChatGoogleGenerativeAI") as mock:
    invoke = mock.return_value.invoke
    for failure in (ProviderError(503), TimeoutError()):
        mock.reset_mock()
        invoke.side_effect = [failure, AIMessage(content="10 XLM [p. 2]")]
        result = send(pdf, "What is the price?")
        assert result.json()["answer"] == "10 XLM [p. 2]"
        assert [c.kwargs["model"] for c in mock.call_args_list] == ["main", "backup"]
        assert invoke.call_args_list[0] == invoke.call_args_list[1]

    for code, status, count in [(503, 503, 2), (403, 502, 1), (429, 429, 1)]:
        mock.reset_mock()
        invoke.side_effect = ProviderError(code)
        result = send(pdf)
        assert result.status_code == status and invoke.call_count == count
        assert "sensitive" not in result.text

    for fallback in ("", "main"):
        with patch.dict(agent.os.environ, GEMINI_FALLBACK_MODEL=fallback):
            mock.reset_mock()
            invoke.side_effect = ProviderError(503)
            assert send(pdf).status_code == 503 and invoke.call_count == 1
print("PASS: bounded Gemini fallback, quota, access errors and safe messages")
