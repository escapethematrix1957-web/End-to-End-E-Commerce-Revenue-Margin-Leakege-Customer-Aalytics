"""CSV ingestion, validation, and aggregation engine for the Ecommerce dashboard.

Rules enforced:
- Uses provided total_sales and net_profit verbatim (never recalculated).
- Average Order Value = total_sales / order_count.
- Currency is unspecified (no currency symbol assumed).
- Missing/invalid values are tracked and handled gracefully.
"""
from __future__ import annotations

import collections
import csv
from datetime import datetime
from pathlib import Path
from typing import Any

REQUIRED_COLUMNS = [
    "order_id",
    "order_date",
    "customer_id",
    "customer_segment",
    "region",
    "city",
    "category",
    "sub_category",
    "unit_price",
    "quantity",
    "discount_rate",
    "total_sales",
    "net_profit",
    "payment_method",
    "marketing_channel",
    "delivery_days",
    "customer_rating",
    "order_status",
]


def _parse_date(value: str | None) -> str | None:
    if not value:
        return None
    s = value.strip()
    try:
        dt = datetime.strptime(s, "%Y-%m-%d")
        return dt.strftime("%Y-%m-%d")
    except ValueError:
        return None


def _parse_float(value: Any) -> float | None:
    if value is None:
        return None
    s = str(value).strip()
    if not s:
        return None
    try:
        num = float(s)
        if num != num or num in (float("inf"), float("-inf")):
            return None
        return num
    except ValueError:
        return None


def load_orders(csv_path: str | Path) -> dict[str, Any]:
    """Load and validate order-level records from CSV."""
    path = Path(csv_path)
    orders: list[dict[str, Any]] = []
    skipped_rows = 0
    invalid_fields = collections.Counter()

    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        headers = [h.strip() for h in (reader.fieldnames or [])]
        missing_columns = [c for c in REQUIRED_COLUMNS if c not in headers]

        raw_count = 0
        for row in reader:
            raw_count += 1
            order_id = (row.get("order_id") or "").strip()
            order_date = _parse_date(row.get("order_date"))
            if not order_id:
                invalid_fields["order_id"] += 1
            if not order_date:
                invalid_fields["order_date"] += 1
            if not order_id or not order_date:
                skipped_rows += 1
                continue

            total_sales = _parse_float(row.get("total_sales"))
            net_profit = _parse_float(row.get("net_profit"))
            discount_rate = _parse_float(row.get("discount_rate"))
            delivery_days = _parse_float(row.get("delivery_days"))
            customer_rating = _parse_float(row.get("customer_rating"))

            if total_sales is None:
                invalid_fields["total_sales"] += 1
            if net_profit is None:
                invalid_fields["net_profit"] += 1
            if discount_rate is None or not (0.0 <= discount_rate <= 1.0):
                invalid_fields["discount_rate"] += 1
                discount_rate = None
            if delivery_days is None or delivery_days < 0:
                invalid_fields["delivery_days"] += 1
                delivery_days = None
            if customer_rating is None or not (0.0 <= customer_rating <= 5.0):
                invalid_fields["customer_rating"] += 1
                customer_rating = None

            orders.append(
                {
                    "order_id": order_id,
                    "order_date": order_date,
                    "order_month": order_date[:7],
                    "customer_id": (row.get("customer_id") or "Unknown").strip() or "Unknown",
                    "customer_segment": (row.get("customer_segment") or "Unknown").strip() or "Unknown",
                    "region": (row.get("region") or "Unknown").strip() or "Unknown",
                    "city": (row.get("city") or "Unknown").strip() or "Unknown",
                    "category": (row.get("category") or "Unknown").strip() or "Unknown",
                    "sub_category": (row.get("sub_category") or "Unknown").strip() or "Unknown",
                    "total_sales": total_sales,
                    "net_profit": net_profit,
                    "discount_rate": discount_rate,
                    "marketing_channel": (row.get("marketing_channel") or "Unknown").strip() or "Unknown",
                    "delivery_days": delivery_days,
                    "customer_rating": customer_rating,
                    "order_status": (row.get("order_status") or "Unknown").strip() or "Unknown",
                }
            )

    return {
        "orders": orders,
        "quality": {
            "raw_rows": raw_count,
            "valid_rows": len(orders),
            "skipped_rows": skipped_rows,
            "missing_columns": missing_columns,
            "invalid_fields": dict(invalid_fields),
        },
    }


def compute_kpis(orders: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute summary KPIs from validated orders."""
    n = len(orders)
    sales_vals = [o["total_sales"] for o in orders if o["total_sales"] is not None]
    profit_vals = [o["net_profit"] for o in orders if o["net_profit"] is not None]
    rating_vals = [o["customer_rating"] for o in orders if o["customer_rating"] is not None]
    delivery_vals = [o["delivery_days"] for o in orders if o["delivery_days"] is not None]

    total_sales = sum(sales_vals)
    total_profit = sum(profit_vals)
    aov = (total_sales / n) if (n > 0 and sales_vals) else None
    avg_rating = (sum(rating_vals) / len(rating_vals)) if rating_vals else None
    avg_delivery = (sum(delivery_vals) / len(delivery_vals)) if delivery_vals else None

    return {
        "order_count": n,
        "total_sales": total_sales if sales_vals else None,
        "total_profit": total_profit if profit_vals else None,
        "aov": aov,
        "avg_rating": avg_rating,
        "avg_delivery_days": avg_delivery,
    }


def aggregate_monthly(orders: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}
    for o in orders:
        key = o["order_month"]
        b = buckets.setdefault(key, {"month": key, "sales": 0.0, "profit": 0.0, "orders": 0})
        b["orders"] += 1
        if o["total_sales"] is not None:
            b["sales"] += o["total_sales"]
        if o["net_profit"] is not None:
            b["profit"] += o["net_profit"]
    return [buckets[k] for k in sorted(buckets)]


def aggregate_dimension(
    orders: list[dict[str, Any]],
    field: str,
    sort_by: str = "sales",
) -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}
    for o in orders:
        key = o[field]
        b = buckets.setdefault(
            key,
            {
                "key": key,
                "orders": 0,
                "sales": 0.0,
                "profit": 0.0,
                "disc_sum": 0.0,
                "disc_n": 0,
                "deliv_sum": 0.0,
                "deliv_n": 0,
                "rating_sum": 0.0,
                "rating_n": 0,
            },
        )
        b["orders"] += 1
        if o["total_sales"] is not None:
            b["sales"] += o["total_sales"]
        if o["net_profit"] is not None:
            b["profit"] += o["net_profit"]
        if o["discount_rate"] is not None:
            b["disc_sum"] += o["discount_rate"]
            b["disc_n"] += 1
        if o["delivery_days"] is not None:
            b["deliv_sum"] += o["delivery_days"]
            b["deliv_n"] += 1
        if o["customer_rating"] is not None:
            b["rating_sum"] += o["customer_rating"]
            b["rating_n"] += 1

    results = []
    for b in buckets.values():
        results.append(
            {
                "key": b["key"],
                "orders": b["orders"],
                "sales": b["sales"],
                "profit": b["profit"],
                "avg_discount_pct": (b["disc_sum"] / b["disc_n"] * 100.0) if b["disc_n"] else None,
                "avg_delivery_days": (b["deliv_sum"] / b["deliv_n"]) if b["deliv_n"] else None,
                "avg_rating": (b["rating_sum"] / b["rating_n"]) if b["rating_n"] else None,
            }
        )

    results.sort(key=lambda r: r.get(sort_by, 0) or 0, reverse=True)
    return results


def aggregate_discount_tiers(orders: list[dict[str, Any]]) -> list[dict[str, Any]]:
    tiers: dict[float, list[float]] = collections.defaultdict(list)
    for o in orders:
        if o["discount_rate"] is not None and o["net_profit"] is not None:
            rate_pct = round(o["discount_rate"] * 100.0, 1)
            tiers[rate_pct].append(o["net_profit"])

    out = []
    for rate_pct in sorted(tiers):
        vals = tiers[rate_pct]
        out.append(
            {
                "rate_pct": rate_pct,
                "orders": len(vals),
                "avg_profit": sum(vals) / len(vals),
                "non_positive": sum(1 for v in vals if v <= 0),
            }
        )
    return out
