"""investimentos: aplicações, resgates, Selic diária e alíquotas de IR

Revision ID: 0004
Revises: 0003
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004"
down_revision: Union[str, None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


IR_SEED = """
INSERT INTO ir_tax_rates (investment_type, min_days, max_days, rate)
SELECT * FROM (VALUES
    ('CDB', 0,   180,  22.50),
    ('CDB', 181, 360,  20.00),
    ('CDB', 361, 720,  17.50),
    ('CDB', 721, NULL::int, 15.00)
) v(investment_type, min_days, max_days, rate)
WHERE NOT EXISTS (SELECT 1 FROM ir_tax_rates WHERE investment_type = 'CDB')
"""


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())

    if not insp.has_table("ir_tax_rates"):
        op.create_table(
            "ir_tax_rates",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("investment_type", sa.String(20), nullable=False, index=True),
            sa.Column("min_days", sa.Integer(), nullable=False),
            sa.Column("max_days", sa.Integer(), nullable=True),
            sa.Column("rate", sa.Numeric(5, 2), nullable=False),
            sa.UniqueConstraint("investment_type", "min_days", name="uq_ir_tax_rates_type_min"),
        )

    if not insp.has_table("selic_daily"):
        op.create_table(
            "selic_daily",
            sa.Column("date", sa.Date(), primary_key=True),
            sa.Column("rate", sa.Numeric(12, 8), nullable=False),
            sa.Column("ingested_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if not insp.has_table("investments"):
        op.create_table(
            "investments",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("investment_type", sa.String(20), nullable=False, server_default="CDB"),
            sa.Column("institution", sa.String(100), nullable=False),
            sa.Column("institution_icon", sa.String(255)),
            sa.Column("cdi_pct", sa.Numeric(7, 2), nullable=False),
            sa.Column("amount", sa.Numeric(14, 2), nullable=False),
            sa.Column("application_date", sa.Date(), nullable=False),
            sa.Column("notes", sa.String()),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    if not insp.has_table("investment_withdrawals"):
        op.create_table(
            "investment_withdrawals",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("investment_type", sa.String(20), nullable=False, server_default="CDB"),
            sa.Column("institution", sa.String(100), nullable=False),
            sa.Column("amount", sa.Numeric(14, 2), nullable=False),
            sa.Column("withdrawal_date", sa.Date(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )

    op.execute(IR_SEED)


def downgrade() -> None:
    op.drop_table("investment_withdrawals")
    op.drop_table("investments")
    op.drop_table("selic_daily")
    op.drop_table("ir_tax_rates")
