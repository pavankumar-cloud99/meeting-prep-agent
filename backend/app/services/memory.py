from functools import lru_cache
from hindsight_client import Hindsight

from ..config import get_settings


@lru_cache
def client() -> Hindsight:
    settings = get_settings()
    options = {"base_url": settings.hindsight_base_url, "timeout": 45.0}
    if settings.hindsight_api_key:
        options["api_key"] = settings.hindsight_api_key
    return Hindsight(**options)


def retain_meeting(meeting: dict):
    attendees = ", ".join(meeting.get("attendees", [])) or "Not specified"
    content = (
        f"Meeting: {meeting['title']}\nDate: {meeting.get('scheduled_at') or meeting.get('created_at')}\n"
        f"Attendees: {attendees}\nNotes:\n{meeting.get('notes', '')}\n"
        f"Summary:\n{meeting.get('summary', '')}"
    )
    client().retain(
        bank_id=get_settings().hindsight_bank_id,
        content=content,
        context=f"Meeting notes and outcomes for {meeting['title']}",
        document_id=f"meeting-{meeting['id']}",
        metadata={"meeting_id": meeting["id"], "title": meeting["title"]},
    )


def recall_context(query: str) -> list[str]:
    result = client().recall(
        bank_id=get_settings().hindsight_bank_id,
        query=query,
        budget="mid",
        max_tokens=2500,
    )
    return [memory.text for memory in result.results if getattr(memory, "text", "")]


def reflect_context(query: str) -> str:
    answer = client().reflect(
        bank_id=get_settings().hindsight_bank_id,
        query=query,
        budget="mid",
        context="Preparing a concise, evidence-grounded meeting briefing from prior discussions.",
    )
    return answer.text or ""


def close_client():
    if client.cache_info().currsize:
        client().close()
        client.cache_clear()
