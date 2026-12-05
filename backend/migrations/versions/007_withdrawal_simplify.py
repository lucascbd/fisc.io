"""investment_withdrawals: remove investment_id e is_net — resgate é sempre o líquido, ordem automática

Revision ID: 0007
Revises: 0006
"""
from typing import Sequence, Union

from alembic import op


revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE investment_withdrawals DROP COLUMN IF EXISTS is_net")
    op.execute("ALTER TABLE investment_withdrawals DROP COLUMN IF EXISTS investment_id")


def downgrade() -> None:
    op.execute("ALTER TABLE investment_withdrawals ADD COLUMN IF NOT EXISTS investment_id INTEGER REFERENCES investments(id) ON DELETE CASCADE")
    op.execute("ALTER TABLE investment_withdrawals ADD COLUMN IF NOT EXISTS is_net BOOLEAN NOT NULL DEFAULT TRUE")
