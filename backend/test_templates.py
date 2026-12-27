from unittest.mock import patch
from app import templates
from fastapi import HTTPException

fixtures = {
    "resume": (b"Python\n---JOB---\nPython\nRust", "Job L2"),
    "code": (b"raise Exception('private')\n# TODO review", "source.txt:2"),
    "research": (b"JSON string private", "rfc8259.txt"),
}


def check_previews():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app import catalog

    app = FastAPI()
    app.include_router(catalog.router)
    client = TestClient(app)

    def preview(kind, data, limit=100):
        return client.post(
            "/studio/preview",
            data={"template": kind, "max_items": limit},
            files={"file": ("sample.txt", data, "text/plain")},
        )

    with (
        patch.object(catalog.orders, "identity", return_value="creator"),
        patch.object(catalog, "database"),
        patch.object(catalog.uploads, "budget"),
        patch.object(catalog.uploads, "parse", side_effect=OSError),
    ):
        for kind in ("resume", "code"):
            data, expected = fixtures[kind]
            response = preview(kind, data)
            assert response.status_code == 200 and expected in response.json()["preview"]
            assert preview(kind, data, limit=1).status_code == 422
        assert preview("resume", b"missing separator").status_code == 422
        assert preview("code", b"x" * 65537).status_code == 422
        query = b"How are JSON strings represented?"
        evidence = "Synthetic evidence about strings represented in JSON."
        with patch.object(templates, "retrieve", return_value=evidence) as get:
            assert preview("research", b"x" * 241).status_code == 422
            get.assert_not_called()
            response = preview("research", query)
            assert response.status_code == 200
            assert "rfc8259.txt" in response.json()["preview"]
            assert [c.args[0] for c in get.call_args_list] == list(templates.SOURCES)
        with patch.object(templates, "retrieve", side_effect=[evidence, TimeoutError]):
            result = preview("research", query).json()["preview"]
            assert "Partial preview" in result and "rfc8259.txt" in result
        with patch.object(templates, "retrieve", side_effect=TimeoutError):
            response = preview("research", query)
            assert response.status_code == 503 and "RFC" in response.json()["detail"]


if __name__ == "__main__":
    check_previews()
    with patch.object(
        templates,
        "retrieve",
        return_value="JSON string evidence for the synthetic standards fixture.",
    ) as get:
        for k, (data, expected) in fixtures.items():
            result = templates.run(data, k)
            assert expected in result["text"] and "private" not in result["text"]
        assert [c.args[0] for c in get.call_args_list] == list(templates.SOURCES)
    try:
        templates.run(b"person@example.com\n---JOB---\nRust", "resume")
    except HTTPException:
        pass
    else:
        raise AssertionError()
    print("PASS template fixtures")
