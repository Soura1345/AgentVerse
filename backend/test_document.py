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
