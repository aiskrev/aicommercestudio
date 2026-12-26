"""The ROI formulas of the website (`apps/web/src/lib/roi.ts`), used to check a submitted result on the server.

Both sides are tested with the same vectors (`roi.vectors.json`). Released time is capacity, not money: only the share
the visitor chose counts as a saving.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class RoiInputs:
    volume: float
    minutes: float
    hourly_cost: float
    coverage: float
    time_reduction: float
    review_minutes: float
    exception_rate: float
    implementation_cost: float
    run_cost: float
    maintenance_cost: float
    horizon: int
    realization: float


@dataclass(frozen=True)
class RoiResult:
    hours_released: float
    realized_savings: float
    net_monthly: float
    payback_months: float | None
    net_horizon: float


def hours_released(
    volume: float, minutes: float, coverage: float, time_reduction: float, review_minutes: float, exception_rate: float
) -> float:
    automated = volume * coverage / 100
    exceptions = automated * exception_rate / 100
    future = (
        (volume - automated) * minutes
        + automated * (minutes * (1 - time_reduction / 100) + review_minutes)
        + exceptions * minutes
    ) / 60
    return volume * minutes / 60 - future


def calculate(inputs: RoiInputs) -> RoiResult:
    hours = hours_released(
        inputs.volume,
        inputs.minutes,
        inputs.coverage,
        inputs.time_reduction,
        inputs.review_minutes,
        inputs.exception_rate,
    )
    capacity = hours * inputs.hourly_cost
    # Extra time costs money in full; released time counts only for the chosen share.
    savings = capacity * inputs.realization / 100 if hours >= 0 else capacity
    net = savings - inputs.run_cost - inputs.maintenance_cost
    payback = None
    if net > 0:
        payback = 0.0 if inputs.implementation_cost == 0 else inputs.implementation_cost / net
    return RoiResult(hours, savings, net, payback, inputs.horizon * net - inputs.implementation_cost)
