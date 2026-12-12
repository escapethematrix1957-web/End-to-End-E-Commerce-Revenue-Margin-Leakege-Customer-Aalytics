"""Generate high-DPI Matplotlib PNG charts for the Ecommerce Dashboard.

Run from the project root:
    python src/generate_charts.py

Outputs 7 PNG charts to assets/charts/ which can be viewed inside the
dashboard's "Matplotlib (Python)" view tab.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.analytics import (
    aggregate_dimension,
    aggregate_discount_tiers,
    aggregate_monthly,
    compute_kpis,
    load_orders,
)

PALETTE = {
    "sales": "#3B5BDB",
    "profit": "#0D9488",
    "negative": "#E11D48",
    "discount": "#D97706",
    "rating": "#7C3AED",
    "orders": "#4F46E5",
    "grid": "#E2E8F0",
    "text": "#0F172A",
    "muted": "#64748B",
}


def _apply_style() -> None:
    plt.rcParams.update(
        {
            "figure.facecolor": "#FFFFFF",
            "axes.facecolor": "#FFFFFF",
            "axes.edgecolor": "#CBD5E1",
            "axes.labelcolor": PALETTE["text"],
            "xtick.color": PALETTE["muted"],
            "ytick.color": PALETTE["muted"],
            "font.size": 10,
            "axes.titlesize": 12,
            "axes.titleweight": "bold",
        }
    )


def _save_empty(out_path: Path, title: str, reason: str) -> None:
    fig, ax = plt.subplots(figsize=(8, 4.2), dpi=150)
    ax.axis("off")
    ax.text(0.5, 0.58, title, ha="center", va="center", fontsize=13, fontweight="bold", color=PALETTE["text"])
    ax.text(0.5, 0.42, reason, ha="center", va="center", fontsize=10, color=PALETTE["muted"], wrap=True)
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_time_series(orders: list[dict], out_path: Path) -> None:
    monthly = aggregate_monthly(orders)
    if not monthly:
        _save_empty(out_path, "Sales & Net Profit Over Time", "No valid order_date records available.")
        return

    labels = [m["month"][2:] for m in monthly]
    sales = [m["sales"] for m in monthly]
    profit = [m["profit"] for m in monthly]
    x = list(range(len(monthly)))

    fig, ax = plt.subplots(figsize=(11, 4.4), dpi=150)
    ax.bar(x, sales, width=0.58, color=PALETTE["sales"], alpha=0.88, label="Total Sales")
    ax.plot(x, profit, color=PALETTE["profit"], marker="o", linewidth=2.2, markersize=4.5, label="Net Profit")
    ax.axhline(0, color="#94A3B8", linewidth=0.9, linestyle="--")

    ax.set_title("1. Sales & Net Profit Over Time (Monthly, Currency Unspecified)")
    ax.set_ylabel("Amount (units)")
    ax.set_xticks(x[::2])
    ax.set_xticklabels([labels[i] for i in x[::2]], rotation=30, ha="right")
    ax.grid(axis="y", color=PALETTE["grid"], linestyle="-", linewidth=0.8)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(frameon=False, loc="upper left")
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_product_breakdown(orders: list[dict], out_path: Path) -> None:
    cats = aggregate_dimension(orders, "category", "sales")
    subs = aggregate_dimension(orders, "sub_category", "sales")[:10]
    if not cats:
        _save_empty(out_path, "Product Category & Subcategory", "No valid category records available.")
        return

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.6), dpi=150)

    # Categories
    y1 = list(range(len(cats)))[::-1]
    h = 0.36
    ax1.barh([y + h / 2 for y in y1], [c["sales"] for c in cats], height=h, color=PALETTE["sales"], label="Total Sales")
    ax1.barh([y - h / 2 for y in y1], [c["profit"] for c in cats], height=h, color=PALETTE["profit"], label="Net Profit")
    ax1.set_yticks(y1)
    ax1.set_yticklabels([c["key"] for c in cats])
    ax1.set_title("By Category")
    ax1.set_xlabel("Amount (units)")
    ax1.grid(axis="x", color=PALETTE["grid"])
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)
    ax1.legend(frameon=False, loc="lower right")

    # Top 10 Subcategories
    y2 = list(range(len(subs)))[::-1]
    ax2.barh([y + h / 2 for y in y2], [s["sales"] for s in subs], height=h, color=PALETTE["sales"], label="Total Sales")
    ax2.barh([y - h / 2 for y in y2], [s["profit"] for s in subs], height=h, color=PALETTE["profit"], label="Net Profit")
    ax2.set_yticks(y2)
    ax2.set_yticklabels([s["key"] for s in subs])
    ax2.set_title("Top 10 Subcategories (by Sales)")
    ax2.set_xlabel("Amount (units)")
    ax2.grid(axis="x", color=PALETTE["grid"])
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    fig.suptitle("2. Sales & Profit by Product Category and Subcategory (Currency Unspecified)", fontweight="bold")
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_geo_breakdown(orders: list[dict], out_path: Path) -> None:
    regions = aggregate_dimension(orders, "region", "sales")
    cities = aggregate_dimension(orders, "city", "sales")[:10]
    if not regions:
        _save_empty(out_path, "Sales & Profit by Region & City", "No valid geographic records available.")
        return

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.5), dpi=150)
    h = 0.36

    y1 = list(range(len(regions)))[::-1]
    ax1.barh([y + h / 2 for y in y1], [r["sales"] for r in regions], height=h, color=PALETTE["sales"], label="Total Sales")
    ax1.barh([y - h / 2 for y in y1], [r["profit"] for r in regions], height=h, color=PALETTE["profit"], label="Net Profit")
    ax1.set_yticks(y1)
    ax1.set_yticklabels([r["key"] for r in regions])
    ax1.set_title("By Region")
    ax1.set_xlabel("Amount (units)")
    ax1.grid(axis="x", color=PALETTE["grid"])
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)
    ax1.legend(frameon=False, loc="lower right")

    y2 = list(range(len(cities)))[::-1]
    ax2.barh([y + h / 2 for y in y2], [c["sales"] for c in cities], height=h, color=PALETTE["sales"])
    ax2.barh([y - h / 2 for y in y2], [c["profit"] for c in cities], height=h, color=PALETTE["profit"])
    ax2.set_yticks(y2)
    ax2.set_yticklabels([c["key"] for c in cities])
    ax2.set_title("Top 10 Cities (by Sales)")
    ax2.set_xlabel("Amount (units)")
    ax2.grid(axis="x", color=PALETTE["grid"])
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    fig.suptitle("3. Sales & Profit by Region and City (Currency Unspecified)", fontweight="bold")
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_marketing_channels(orders: list[dict], out_path: Path) -> None:
    channels = aggregate_dimension(orders, "marketing_channel", "orders")
    if not channels:
        _save_empty(out_path, "Orders & Profit by Marketing Channel", "No valid marketing_channel records available.")
        return

    x = list(range(len(channels)))
    w = 0.36
    fig, ax1 = plt.subplots(figsize=(8.8, 4.4), dpi=150)
    ax2 = ax1.twinx()

    b1 = ax1.bar([i - w / 2 for i in x], [c["orders"] for c in channels], width=w, color=PALETTE["orders"], label="Order Count")
    b2 = ax2.bar([i + w / 2 for i in x], [c["profit"] for c in channels], width=w, color=PALETTE["profit"], label="Net Profit")

    ax1.set_xticks(x)
    ax1.set_xticklabels([c["key"] for c in channels])
    ax1.set_ylabel("Order Count", color=PALETTE["orders"])
    ax2.set_ylabel("Net Profit (units, currency unspecified)", color=PALETTE["profit"])
    ax1.set_title("4. Observed Orders & Net Profit by Marketing Channel (Non-Causal)")
    ax1.grid(axis="y", color=PALETTE["grid"])
    ax1.spines["top"].set_visible(False)
    ax2.spines["top"].set_visible(False)

    lines = [b1, b2]
    labels = [l.get_label() for l in lines]
    ax1.legend(lines, labels, frameon=False, loc="upper right")
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_customer_segments(orders: list[dict], out_path: Path) -> None:
    segs = aggregate_dimension(orders, "customer_segment", "sales")
    if not segs:
        _save_empty(out_path, "Customer Segment Performance", "No valid customer_segment records available.")
        return

    x = list(range(len(segs)))
    w = 0.34
    fig, ax1 = plt.subplots(figsize=(8.6, 4.4), dpi=150)
    ax2 = ax1.twinx()

    b1 = ax1.bar([i - w / 2 for i in x], [s["sales"] for s in segs], width=w, color=PALETTE["sales"], label="Total Sales")
    b2 = ax1.bar([i + w / 2 for i in x], [s["profit"] for s in segs], width=w, color=PALETTE["profit"], label="Net Profit")
    disc_vals = [s["avg_discount_pct"] or 0.0 for s in segs]
    l1 = ax2.plot(x, disc_vals, color=PALETTE["discount"], marker="D", markersize=7, linewidth=2, linestyle="--", label="Avg Discount Rate (%)")

    for i, val in enumerate(disc_vals):
        ax2.annotate(f"{val:.1f}%", (x[i], val), textcoords="offset points", xytext=(0, 8), ha="center", fontweight="bold", color=PALETTE["discount"])

    ax1.set_xticks(x)
    ax1.set_xticklabels([s["key"] for s in segs])
    ax1.set_ylabel("Sales / Net Profit (units)")
    ax2.set_ylabel("Avg Discount Rate (%)", color=PALETTE["discount"])
    ax2.set_ylim(0, max(20, max(disc_vals) + 6))
    ax1.set_title("5. Sales, Profit & Avg Discount Rate by Customer Segment")
    ax1.grid(axis="y", color=PALETTE["grid"])
    ax1.spines["top"].set_visible(False)
    ax2.spines["top"].set_visible(False)

    handles = [b1, b2, l1[0]]
    ax1.legend(handles, [h.get_label() for h in handles], frameon=False, loc="upper right")
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_discount_vs_profit(orders: list[dict], out_path: Path) -> None:
    pts = [
        (o["discount_rate"] * 100.0, o["net_profit"])
        for o in orders
        if o["discount_rate"] is not None and o["net_profit"] is not None
    ]
    tiers = aggregate_discount_tiers(orders)
    if not pts:
        _save_empty(out_path, "Discount Rate vs. Net Profit", "No valid discount_rate and net_profit pairs available.")
        return

    pos_x = [p[0] for p in pts if p[1] > 0]
    pos_y = [p[1] for p in pts if p[1] > 0]
    neg_x = [p[0] for p in pts if p[1] <= 0]
    neg_y = [p[1] for p in pts if p[1] <= 0]

    fig, ax = plt.subplots(figsize=(8.8, 4.5), dpi=150)
    ax.scatter(pos_x, pos_y, s=14, alpha=0.28, color=PALETTE["profit"], label="Order Profit > 0")
    if neg_x:
        ax.scatter(neg_x, neg_y, s=18, alpha=0.7, color=PALETTE["negative"], label="Order Profit <= 0")

    ax.axhline(0, color=PALETTE["negative"], linestyle="--", linewidth=1.2, alpha=0.75, label="Break-even (0)")
    ax.plot(
        [t["rate_pct"] for t in tiers],
        [t["avg_profit"] for t in tiers],
        color=PALETTE["text"],
        marker="o",
        markerfacecolor=PALETTE["discount"],
        markeredgecolor="#FFFFFF",
        markersize=7,
        linewidth=2.2,
        label="Mean Net Profit by Rate",
    )

    ax.set_title("6. Observed Relationship: Discount Rate (%) vs. Net Profit (Non-Causal)")
    ax.set_xlabel("Discount Rate (%)")
    ax.set_ylabel("Net Profit (units, currency unspecified)")
    ax.grid(True, color=PALETTE["grid"])
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(frameon=False, loc="upper right", fontsize=8.5)
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_delivery_and_ratings(orders: list[dict], out_path: Path) -> None:
    by_status = aggregate_dimension(orders, "order_status", "orders")
    by_region = aggregate_dimension(orders, "region", "orders")
    if not by_status and not by_region:
        _save_empty(out_path, "Delivery Days & Customer Ratings", "No valid delivery_days or customer_rating records.")
        return

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.5), dpi=150)
    for ax, rows, title in [
        (ax1, by_status, "By Order Status"),
        (ax2, by_region, "By Region"),
    ]:
        x = list(range(len(rows)))
        w = 0.35
        ax_r = ax.twinx()
        b1 = ax.bar([i - w / 2 for i in x], [r["avg_delivery_days"] or 0 for r in rows], width=w, color=PALETTE["discount"], label="Avg Delivery Days")
        b2 = ax_r.bar([i + w / 2 for i in x], [r["avg_rating"] or 0 for r in rows], width=w, color=PALETTE["rating"], label="Avg Rating (0-5)")
        ax.set_xticks(x)
        ax.set_xticklabels([r["key"] for r in rows], rotation=12, ha="right")
        ax.set_ylabel("Avg Delivery Days", color=PALETTE["discount"])
        ax_r.set_ylabel("Avg Rating (0-5)", color=PALETTE["rating"])
        ax_r.set_ylim(0, 5.5)
        ax.set_title(title)
        ax.grid(axis="y", color=PALETTE["grid"])
        ax.spines["top"].set_visible(False)
        ax_r.spines["top"].set_visible(False)
        if ax is ax1:
            ax.legend([b1, b2], [b1.get_label(), b2.get_label()], frameon=False, loc="upper right", fontsize=8.5)

    fig.suptitle("7. Delivery Days & Customer Ratings Comparison", fontweight="bold")
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def main(csv_path: Path | None = None, out_dir: Path | None = None) -> list[Path]:
    _apply_style()
    src_csv = csv_path or (PROJECT_ROOT / "ecommerce_sales_analytics_5000.csv")
    dest_dir = out_dir or (PROJECT_ROOT / "assets" / "charts")
    dest_dir.mkdir(parents=True, exist_ok=True)

    dataset = load_orders(src_csv)
    orders = dataset["orders"]
    kpis = compute_kpis(orders)
    print(f"Loaded {kpis['order_count']} orders | Sales={kpis['total_sales']:.2f} | Profit={kpis['total_profit']:.2f}")

    outputs = [
        ("01_sales_profit_over_time.png", plot_time_series),
        ("02_category_subcategory.png", plot_product_breakdown),
        ("03_region_city.png", plot_geo_breakdown),
        ("04_marketing_channels.png", plot_marketing_channels),
        ("05_customer_segments.png", plot_customer_segments),
        ("06_discount_vs_profit.png", plot_discount_vs_profit),
        ("07_delivery_and_ratings.png", plot_delivery_and_ratings),
    ]

    saved: list[Path] = []
    for filename, fn in outputs:
        target = dest_dir / filename
        fn(orders, target)
        saved.append(target)
        print(f"Saved: {target}")
    return saved


if __name__ == "__main__":
    main()
