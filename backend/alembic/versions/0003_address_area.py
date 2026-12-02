"""address area (Census place / Alexandria small area) for area search

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-02
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('address', schema=None) as batch_op:
        batch_op.add_column(sa.Column('area', sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column('area_group', sa.String(length=60), nullable=True))
        batch_op.create_index(batch_op.f('ix_address_area'), ['area'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('address', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_address_area'))
        batch_op.drop_column('area_group')
        batch_op.drop_column('area')
