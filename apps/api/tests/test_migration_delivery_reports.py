"""Migrations 0036 (project delivery) and 0037 (value reports) on a populated database; synthetic data only.

Old projects and stages keep every value and get neutral defaults. The downgrade is allowed while it loses no answer of
a customer and no approved report, and the upgrade can be repeated after it.
"""

from __future__ import annotations

import uuid

import pytest
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text

from tests.conftest import TEST_DATABASE_URL, alembic_config, recreate_database
from tests.test_migration_legal_populated import _counts, _populate

NAME = "acs_migration_delivery"
URL = TEST_DATABASE_URL.rsplit("/", 1)[0] + f"/{NAME}"
NEW_TABLES = {
    "document_reviews",
    "project_result_links",
    "project_changes",
    "project_handover_items",
    "ops_value_reports",
}
PROJECT = uuid.UUID("11111111-1111-1111-1111-111111111111")


def _before(cfg) -> str:
    return ScriptDirectory.from_config(cfg).get_revision("0036").down_revision


@pytest.fixture
def migrated():
    recreate_database(NAME)
    cfg = alembic_config(URL)
    command.upgrade(cfg, "0025")
    engine = create_engine(URL)
    ids = _populate(engine)
    command.upgrade(cfg, _before(cfg))
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO commercial_projects (id, workspace_id, title, status, revision, approved_at) "
                "VALUES (:p, :w, 'Стар проект', 'in_progress', 7, now())"
            ),
            {"p": PROJECT, "w": ids["workspace"]},
        )
        conn.execute(
            text(
                "INSERT INTO project_milestones (id, project_id, position, title, status) "
                "VALUES (gen_random_uuid(), :p, 0, 'Структура', 'done')"
            ),
            {"p": PROJECT},
        )
        conn.execute(
            text(
                "INSERT INTO ops_organizations (id, slug, name, created_at) "
                "VALUES (gen_random_uuid(), 'old', 'Old', now())"
            )
        )
    before = _counts(engine)
    yield cfg, engine, before
    engine.dispose()


def _tables(engine) -> set[str]:
    return set(inspect(engine).get_table_names())


def _project(engine) -> tuple:
    with engine.connect() as conn:
        project = conn.execute(text("SELECT title, status, revision FROM commercial_projects")).one()
        return (*project, *conn.execute(text("SELECT title, status FROM project_milestones")).one())


def test_old_projects_keep_their_values_and_the_upgrade_can_be_repeated(migrated):
    cfg, engine, before = migrated
    old = _project(engine)
    assert not NEW_TABLES & _tables(engine)
    for _ in range(2):
        command.upgrade(cfg, "0037")
        assert _tables(engine) >= NEW_TABLES
        assert (_counts(engine), _project(engine)) == (before, old)
        with engine.connect() as conn:
            assert conn.execute(text("SELECT waiting_on, dependency FROM project_milestones")).one() == ("none", None)
            assert conn.execute(text("SELECT handover_published_at FROM commercial_projects")).scalar_one() is None
        command.downgrade(cfg, _before(cfg))
        assert not NEW_TABLES & _tables(engine)
        assert (_counts(engine), _project(engine)) == (before, old)
    assert "waiting_on" not in {c["name"] for c in inspect(engine).get_columns("project_milestones")}


def test_the_downgrade_never_drops_an_approved_report(migrated):
    cfg, engine, _before_counts = migrated
    command.upgrade(cfg, "0037")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO ops_value_reports (id, organization_id, period, status, inputs, payload, fingerprint, "
                "approved_at) SELECT gen_random_uuid(), id, '2026-11', 'approved', '{}', '{}', repeat('a', 64), now() "
                "FROM ops_organizations"
            )
        )
    with pytest.raises(RuntimeError, match="1 approved value reports"):
        command.downgrade(cfg, "0036")
    assert "ops_value_reports" in _tables(engine)
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM ops_value_reports"))
    command.downgrade(cfg, "0036")
    assert "ops_value_reports" not in _tables(engine)


def test_the_downgrade_never_drops_a_customers_answer(migrated):
    cfg, engine, _before_counts = migrated
    command.upgrade(cfg, "0036")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO project_changes (id, project_id, number, title, scope_impact, state, decided_at) "
                "VALUES (gen_random_uuid(), :p, 1, 'Още един език', 'Страниците и на немски', 'agreed', now())"
            ),
            {"p": PROJECT},
        )
    with pytest.raises(RuntimeError, match="1 scope changes"):
        command.downgrade(cfg, _before(cfg))
    with engine.begin() as conn:
        conn.execute(text("UPDATE project_changes SET state = 'draft', decided_at = NULL"))
    command.downgrade(cfg, _before(cfg))
    assert not NEW_TABLES & _tables(engine)
