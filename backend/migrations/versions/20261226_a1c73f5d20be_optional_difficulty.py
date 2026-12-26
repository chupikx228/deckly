from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a1c73f5d20be"
down_revision: str | None = "8c4e2f7a1b93"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("generation_jobs", "difficulty", existing_type=sa.Text(), nullable=True)


def downgrade() -> None:
    unspecified = op.get_bind().scalar(
        sa.text("SELECT count(*) FROM generation_jobs WHERE difficulty IS NULL")
    )
    if unspecified:
        message = (
            f"{unspecified} jobs carry no difficulty, which the previous revision cannot read; "
            "wait for job retention to purge them, or delete them deliberately, then downgrade"
        )
        raise RuntimeError(message)
    op.alter_column("generation_jobs", "difficulty", existing_type=sa.Text(), nullable=False)
