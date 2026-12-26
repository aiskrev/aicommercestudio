"""What changed in a document since a member last marked it as reviewed. No database here.

The comparison is between two published versions and says what is known: which versions came since, what the team wrote
about each, whether the file's name, type, size or content differ, and how many comments the team added. The system does
not read inside a file, so when a version came without a note the page says that instead of guessing.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Protocol

from app.projects.doc_schemas import NewVersionOut, SinceReviewOut, SizeChange, TextChange


class Version(Protocol):
    number: int
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    note: str | None
    published_at: datetime | None


def up_to_date(current: int, reviewed: int | None, *, own: bool) -> bool:
    """Nothing new for this member: they marked the current version, or it is the one they sent themselves."""
    return own or reviewed == current


def since_review(
    versions: Sequence[Version],
    *,
    reviewed_version: int | None,
    reviewed_at: datetime | None,
    own_current: bool = False,
    team_comment_times: Sequence[datetime] = (),
    approved_versions: Sequence[int] = (),
) -> SinceReviewOut:
    """`versions` are the published ones, oldest first, and there is at least one."""
    current = versions[-1]
    by_number = {version.number: version for version in versions}
    base = by_number.get(reviewed_version) if reviewed_version is not None else None
    if reviewed_version is None and len(versions) > 1:
        base = versions[-2]  # never marked: compare with the version before
    after = reviewed_version if reviewed_version is not None else (base.number if base else 0)
    approved = max((n for n in approved_versions if n in by_number), default=None)
    changed = base is not None and base.number != current.number
    return SinceReviewOut(
        reviewed_version=reviewed_version,
        reviewed_at=reviewed_at,
        current_version=current.number,
        up_to_date=up_to_date(current.number, reviewed_version, own=own_current),
        reviewed_version_available=reviewed_version is None or reviewed_version in by_number,
        compared_with=base.number if changed and base else None,
        new_versions=[
            NewVersionOut(number=version.number, published_at=version.published_at, note=version.note)
            for version in versions
            if version.number > after
        ],
        same_content=bool(changed and base and base.sha256 == current.sha256),
        file_name=(
            TextChange(before=base.filename, after=current.filename)
            if changed and base and base.filename != current.filename
            else None
        ),
        file_type=(
            TextChange(before=base.content_type, after=current.content_type)
            if changed and base and base.content_type != current.content_type
            else None
        ),
        file_size=(
            SizeChange(before=base.size_bytes, after=current.size_bytes)
            if changed and base and base.size_bytes != current.size_bytes
            else None
        ),
        new_team_comments=sum(1 for at in team_comment_times if reviewed_at is None or at > reviewed_at),
        approved_version=approved if approved is not None and approved < current.number else None,
    )
