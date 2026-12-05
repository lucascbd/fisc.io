"""investment_withdrawals: is_net — valor informado é o líquido creditado (bruto calculado)

Revision ID: 0006
Revises: 0005
"""
from typing import Sequence, Union

from alembic import op


revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE investment_withdrawals ADD COLUMN IF NOT EXISTS is_net BOOLEAN NOT NULL DEFAULT FALSE")


def downgrade() -> None:
    op.drop_column("investment_withdrawals", "is_net")
