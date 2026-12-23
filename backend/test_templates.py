from unittest.mock import patch
from app import templates
from fastapi import HTTPException

fixtures = {
    "resume": (b"Python\n---JOB---\nPython\nRust", "Job L2"),
    "code": (b"raise Exception('private')\n# TODO review", "source.txt:2"),
    "research": (b"JSON string private", "rfc8259.txt"),
}
if __name__ == "__main__":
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
