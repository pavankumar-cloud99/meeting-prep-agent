from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, field_validator


class MeetingCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    attendees: list[str] = Field(default_factory=list, max_length=50)
    scheduled_at: datetime | None = None
    notes: str = Field(default="", max_length=30000)

    @field_validator("title")
    @classmethod
    def non_blank_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title cannot be blank")
        return value


class MeetingUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    attendees: list[str] | None = Field(default=None, max_length=50)
    scheduled_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=30000)
    summary: str | None = Field(default=None, max_length=30000)

    @field_validator("title")
    @classmethod
    def non_blank_title(cls, value: str | None) -> str | None:
        if value is not None:
            value = value.strip()
            if not value:
                raise ValueError("title cannot be blank")
        return value


class Meeting(MeetingCreate):
    id: str
    summary: str
    created_at: datetime


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    owner: str = Field(default="", max_length=120)
    due_date: str = Field(default="", max_length=50)
    meeting_id: str | None = None

    @field_validator("title")
    @classmethod
    def non_blank_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title cannot be blank")
        return value


class TaskUpdate(BaseModel):
    status: Literal["open", "done"] | None = None
    title: str | None = Field(default=None, min_length=1, max_length=300)
    owner: str | None = Field(default=None, max_length=120)
    due_date: str | None = Field(default=None, max_length=50)

    @field_validator("title")
    @classmethod
    def non_blank_title(cls, value: str | None) -> str | None:
        if value is not None:
            value = value.strip()
            if not value:
                raise ValueError("title cannot be blank")
        return value


class Task(TaskCreate):
    id: str
    status: Literal["open", "done"]
    created_at: datetime


class SummaryRequest(BaseModel):
    notes: str = Field(min_length=1, max_length=30000)
    title: str = "Meeting notes"
    attendees: list[str] = Field(default_factory=list, max_length=50)
    meeting_id: str | None = None

    @field_validator("notes")
    @classmethod
    def non_blank_notes(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("notes cannot be blank")
        return value


class BriefingRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    attendees: list[str] = Field(default_factory=list, max_length=50)
    agenda: str = Field(default="", max_length=30000)
    scheduled_at: datetime | None = None


class MemoryQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=2000)

    @field_validator("question")
    @classmethod
    def non_blank_question(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question cannot be blank")
        return value


class AIGeneratedContent(BaseModel):
    content: str
    memories_used: int = 0
    memory_context: list[str] = []
