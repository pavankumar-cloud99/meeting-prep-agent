import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from .config import get_settings


@contextmanager
def connection():
    path = Path(get_settings().database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    try:
        yield db
        db.commit()
    finally:
        db.close()


def init_db():
    with connection() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS meetings (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, attendees TEXT NOT NULL DEFAULT '[]',
                scheduled_at TEXT, notes TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '',
                due_date TEXT NOT NULL DEFAULT '', meeting_id TEXT, status TEXT NOT NULL DEFAULT 'open',
                created_at TEXT NOT NULL, FOREIGN KEY(meeting_id) REFERENCES meetings(id) ON DELETE SET NULL
            );
            CREATE INDEX IF NOT EXISTS meetings_schedule_idx ON meetings(scheduled_at);
            CREATE INDEX IF NOT EXISTS tasks_status_idx ON tasks(status);
        """)


def meeting_from_row(row):
    if not row:
        return None
    item = dict(row)
    item["attendees"] = json.loads(item["attendees"])
    return item


def task_from_row(row):
    return dict(row) if row else None


def new_id():
    return str(uuid4())
