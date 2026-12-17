import asyncio
import json
import logging
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from . import database
from .config import get_settings
from .models import BriefingRequest, MeetingCreate, MeetingUpdate, MemoryQuestion, SummaryRequest, TaskCreate, TaskUpdate
from .services import ai, memory

settings = get_settings()
logger = logging.getLogger(__name__)
app = FastAPI(title=settings.app_name, version="1.0.0", description="Meeting preparation with durable Hindsight memory and Groq AI.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)


def extract_action_items(summary: str) -> list[str]:
    """Collect bullet items only from the model's Action items section."""
    items: list[str] = []
    in_actions = False
    for line in summary.splitlines():
        text = line.strip()
        heading = text.strip("#* _").rstrip(":").casefold()
        if heading in {"action items", "action items (unassigned)", "follow-ups", "follow ups"}:
            in_actions = True
            continue
        if text.startswith("#") or (text.endswith(":") and len(text) < 60):
            if in_actions:
                break
        if in_actions and text:
            item = text.lstrip("-*• ").strip()
            if item[:2].rstrip(".").isdigit():
                item = item[2:].lstrip(". )-").strip()
            if item and item not in items:
                items.append(item)
    return items


@app.on_event("startup")
def startup():
    database.init_db()


@app.on_event("shutdown")
def shutdown():
    try:
        memory.close_client()
    except Exception:
        logger.exception("Failed to close Hindsight client cleanly")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": settings.app_name}


@app.get("/api/meetings")
def list_meetings(upcoming: bool = False):
    where = "WHERE scheduled_at >= ?" if upcoming else ""
    params = (datetime.now(timezone.utc).isoformat(),) if upcoming else ()
    with database.connection() as db:
        rows = db.execute(f"SELECT * FROM meetings {where} ORDER BY COALESCE(scheduled_at, created_at) DESC", params).fetchall()
    return [database.meeting_from_row(row) for row in rows]


@app.post("/api/meetings", status_code=201)
async def create_meeting(payload: MeetingCreate):
    meeting_id = database.new_id()
    now = datetime.now(timezone.utc).isoformat()
    item = {"id": meeting_id, **payload.model_dump(mode="json"), "summary": "", "created_at": now}
    with database.connection() as db:
        db.execute("INSERT INTO meetings VALUES (?, ?, ?, ?, ?, ?, ?)", (
            item["id"], item["title"], json.dumps(item["attendees"]), item["scheduled_at"],
            item["notes"], item["summary"], now,
        ))
    memory_status = "not_attempted"
    if item["notes"].strip():
        try:
            await asyncio.to_thread(memory.retain_meeting, item)
            memory_status = "stored"
        except Exception as exc:
            logger.exception("Hindsight retain failed for meeting %s", meeting_id)
            memory_status = "unavailable"
    item["memory_status"] = memory_status
    return item


@app.get("/api/meetings/{meeting_id}")
def get_meeting(meeting_id: str):
    with database.connection() as db:
        row = db.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
    item = database.meeting_from_row(row)
    if not item:
        raise HTTPException(404, "Meeting not found")
    return item


@app.patch("/api/meetings/{meeting_id}")
async def update_meeting(meeting_id: str, payload: MeetingUpdate):
    changes = payload.model_dump(exclude_unset=True, mode="json")
    with database.connection() as db:
        existing = database.meeting_from_row(db.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone())
        if not existing:
            raise HTTPException(404, "Meeting not found")
        values = {**existing, **changes}
        db.execute("UPDATE meetings SET title=?, attendees=?, scheduled_at=?, notes=?, summary=? WHERE id=?", (
            values["title"], json.dumps(values["attendees"]), values["scheduled_at"], values["notes"], values["summary"], meeting_id,
        ))
    try:
        await asyncio.to_thread(memory.retain_meeting, values)
        values["memory_status"] = "stored"
    except Exception as exc:
        logger.exception("Hindsight retain failed for meeting %s", meeting_id)
        values["memory_status"] = "unavailable"
    return values


@app.delete("/api/meetings/{meeting_id}", status_code=204)
def delete_meeting(meeting_id: str):
    with database.connection() as db:
        result = db.execute("DELETE FROM meetings WHERE id = ?", (meeting_id,))
        if result.rowcount == 0:
            raise HTTPException(404, "Meeting not found")


@app.get("/api/tasks")
def list_tasks(status: str | None = Query(default=None, pattern="^(open|done)$")):
    with database.connection() as db:
        rows = db.execute("SELECT * FROM tasks WHERE (? IS NULL OR status = ?) ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, due_date", (status, status)).fetchall()
    return [database.task_from_row(row) for row in rows]


@app.post("/api/tasks", status_code=201)
def create_task(payload: TaskCreate):
    item = {"id": database.new_id(), **payload.model_dump(mode="json"), "status": "open", "created_at": datetime.now(timezone.utc).isoformat()}
    with database.connection() as db:
        if item["meeting_id"] and not db.execute("SELECT 1 FROM meetings WHERE id=?", (item["meeting_id"],)).fetchone():
            raise HTTPException(404, "Linked meeting not found")
        db.execute("INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?)", tuple(item[k] for k in ("id", "title", "owner", "due_date", "meeting_id", "status", "created_at")))
    return item


@app.patch("/api/tasks/{task_id}")
def update_task(task_id: str, payload: TaskUpdate):
    changes = payload.model_dump(exclude_unset=True)
    with database.connection() as db:
        row = db.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Task not found")
        item = {**database.task_from_row(row), **changes}
        db.execute("UPDATE tasks SET title=?, owner=?, due_date=?, status=? WHERE id=?", (item["title"], item["owner"], item["due_date"], item["status"], task_id))
    return item


@app.delete("/api/tasks/{task_id}", status_code=204)
def delete_task(task_id: str):
    with database.connection() as db:
        if db.execute("DELETE FROM tasks WHERE id=?", (task_id,)).rowcount == 0:
            raise HTTPException(404, "Task not found")


@app.post("/api/ai/summarize")
async def summarize(payload: SummaryRequest):
    if payload.meeting_id:
        with database.connection() as db:
            exists = db.execute("SELECT 1 FROM meetings WHERE id=?", (payload.meeting_id,)).fetchone()
        if not exists:
            raise HTTPException(404, "Meeting not found")
    query = f"Previous discussions relevant to {payload.title}; attendees: {', '.join(payload.attendees)}"
    try:
        memories = await asyncio.to_thread(memory.recall_context, query)
        prior = "\n".join(f"- {item}" for item in memories) or "No relevant prior meeting memories were found."
        content = await asyncio.to_thread(ai.generate,
            "You are a precise meeting assistant. Summarize only supported facts. Use headings: Summary, Decisions, Action items, Open questions. Mark missing owners or dates as unassigned; never invent them.",
            f"Meeting: {payload.title}\nAttendees: {', '.join(payload.attendees) or 'Not specified'}\n\nCurrent notes:\n{payload.notes}\n\nRelevant previous discussions from Hindsight memory:\n{prior}",
        )
        memory_status = "not_requested"
        if payload.meeting_id:
            meeting = None
            with database.connection() as db:
                row = db.execute("SELECT * FROM meetings WHERE id=?", (payload.meeting_id,)).fetchone()
                if row:
                    meeting = database.meeting_from_row(row)
                    meeting["summary"] = content
                    db.execute("UPDATE meetings SET summary=? WHERE id=?", (content, payload.meeting_id))
            if meeting:
                try:
                    await asyncio.to_thread(memory.retain_meeting, meeting)
                    memory_status = "stored"
                except Exception:
                    logger.exception("Failed to retain generated summary for meeting %s", payload.meeting_id)
                    memory_status = "unavailable"
        return {"content": content, "memories_used": len(memories), "memory_context": memories, "action_items": extract_action_items(content), "memory_status": memory_status}
    except Exception as exc:
        logger.exception("Meeting summary generation failed")
        raise HTTPException(503, "AI or Hindsight service unavailable. Check backend configuration and service logs.") from exc


@app.post("/api/ai/briefing")
async def prepare_briefing(payload: BriefingRequest):
    query = f"Prepare for upcoming meeting: {payload.title}. Attendees: {', '.join(payload.attendees)}. Agenda: {payload.agenda}"
    try:
        memories = await asyncio.to_thread(memory.recall_context, query)
        reflection = await asyncio.to_thread(memory.reflect_context, query)
        context = "\n".join(f"- {item}" for item in memories) or "No matching stored discussions found."
        content = await asyncio.to_thread(ai.generate,
            "You prepare concise, practical meeting briefs grounded in previous discussions. Separate known context from suggested questions. Never invent commitments, decisions, people, or dates.",
            f"Upcoming meeting: {payload.title}\nDate: {payload.scheduled_at or 'Not set'}\nAttendees: {', '.join(payload.attendees) or 'Not specified'}\nAgenda: {payload.agenda or 'Not provided'}\n\nHindsight recall (previous meeting memories):\n{context}\n\nHindsight reflection across the memory bank:\n{reflection or 'No reflection available.'}\n\nWrite a brief with headings: Context from past discussions, Decisions or commitments to revisit, Suggested agenda, Questions to resolve.",
        )
        return {"content": content, "memories_used": len(memories), "memory_context": memories}
    except Exception as exc:
        logger.exception("Meeting briefing generation failed")
        raise HTTPException(503, "AI or Hindsight service unavailable. Check backend configuration and service logs.") from exc


@app.post("/api/ai/ask")
async def ask_about_meetings(payload: MemoryQuestion):
    try:
        memories = await asyncio.to_thread(memory.recall_context, payload.question)
        if not memories:
            return {"content": "I couldn't find relevant information in the meeting memory. Add notes or try a more specific question.", "memories_used": 0, "memory_context": []}
        context = "\n".join(f"- {item}" for item in memories)
        content = await asyncio.to_thread(ai.generate,
            "Answer questions about prior meetings using only the supplied Hindsight memories. If the memories do not answer the question, say so. Do not invent decisions, attendees, owners, dates, or commitments.",
            f"Question: {payload.question}\n\nRelevant Hindsight memories:\n{context}",
        )
        return {"content": content, "memories_used": len(memories), "memory_context": memories}
    except Exception as exc:
        logger.exception("Meeting memory question failed")
        raise HTTPException(503, "AI or Hindsight service unavailable. Check backend configuration and service logs.") from exc


@app.post("/api/memory/reflect")
async def reflect(query: str = Query(min_length=3, max_length=2000)):
    try:
        answer = await asyncio.to_thread(memory.reflect_context, query)
        return {"content": answer}
    except Exception as exc:
        logger.exception("Hindsight reflection failed")
        raise HTTPException(503, "Hindsight service unavailable. Check backend configuration and service logs.") from exc


@app.get("/api/memory/search")
async def search_memory(query: str = "recent meeting discussions, decisions, and follow-ups"):
    try:
        memories = await asyncio.to_thread(memory.recall_context, query)
        return {"memories": memories, "connected": True}
    except Exception as exc:
        logger.exception("Hindsight recall failed")
        raise HTTPException(503, "Hindsight service unavailable. Check backend configuration and service logs.") from exc


@app.get("/api/memory/status")
async def memory_status():
    try:
        await asyncio.to_thread(memory.recall_context, "meeting memory service connection check")
        return {"connected": True}
    except Exception as exc:
        logger.exception("Hindsight connection check failed")
        return {"connected": False}
