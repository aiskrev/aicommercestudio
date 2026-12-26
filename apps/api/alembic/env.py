from __future__ import annotations

from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

import app.accounts.models  # noqa: F401
import app.analytics.models  # noqa: F401
import app.billing.models  # noqa: F401
import app.compliance.models  # noqa: F401
import app.control.models  # noqa: F401
import app.crm.models  # noqa: F401
import app.invoicing.models  # noqa: F401
import app.models  # noqa: F401  (registers tables on Base.metadata)
import app.projects.delivery_models  # noqa: F401
import app.projects.doc_models  # noqa: F401
import app.projects.models  # noqa: F401
import app.quotations.models  # noqa: F401
import app.quotes.models  # noqa: F401
import app.workspace.models  # noqa: F401
from app.config import get_settings
from app.db import Base

config = context.config
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name, disable_existing_loggers=False)

if not config.get_main_option("sqlalchemy.url"):
    config.set_main_option("sqlalchemy.url", get_settings().database_url.replace("%", "%%"))

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}), prefix="sqlalchemy.", poolclass=pool.NullPool
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
