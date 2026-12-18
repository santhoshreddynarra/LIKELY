from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class ResumeEducationEntry(BaseModel):
    institution: str | None = None
    degree: str | None = None
    branch: str | None = None
    graduationYear: int | None = Field(default=None, ge=2010, le=2035)
    cgpa: float | None = Field(default=None, ge=0.0, le=10.0)


class ResumeExperienceEntry(BaseModel):
    role: str = Field(min_length=1, max_length=160)
    organization: str | None = Field(default=None, max_length=160)
    duration: str | None = Field(default=None, max_length=100)
    highlights: list[str] = Field(default_factory=list)


class ResumeProjectEntry(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    technologies: list[str] = Field(default_factory=list)
    description: str | None = Field(default=None, max_length=1000)


class StructuredResumeData(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    education: list[ResumeEducationEntry] = Field(default_factory=list)
    graduationYear: int | None = Field(default=None, ge=2010, le=2035)
    skills: list[str] = Field(default_factory=list)
    experience: list[ResumeExperienceEntry] = Field(default_factory=list)
    projects: list[ResumeProjectEntry] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


ParseStatus = Literal[
    "COMPLETED",
    "NEEDS_REVIEW",
    "SCANNED_PDF",
    "MALFORMED",
    "UNSUPPORTED_FORMAT",
]


class ResumeParseResult(BaseModel):
    status: ParseStatus
    extractedText: str = ""
    structuredData: StructuredResumeData | None = None
    errorMessage: str | None = None
