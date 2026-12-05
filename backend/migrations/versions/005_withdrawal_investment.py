"""investment_withdrawals: vínculo opcional com a aplicação resgatada

Revision ID: 0005
Revises: 0004
"""
from typing import Sequence, Union

from alembic import op


revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE investment_withdrawals ADD COLUMN IF NOT EXISTS investment_id "
               "INTEGER REFERENCES investments(id) ON DELETE CASCADE")
    op.execute("CREATE INDEX IF NOT EXISTS ix_investment_withdrawals_investment_id "
               "ON investment_withdrawals (investment_id)")


def downgrade() -> None:
    op.drop_column("investment_withdrawals", "investment_id")
