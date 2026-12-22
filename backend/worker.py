"""Run under a process supervisor with the same database and registry as the API."""

import threading

from app.jobs import serve

if __name__ == "__main__":
    serve(threading.Event())
