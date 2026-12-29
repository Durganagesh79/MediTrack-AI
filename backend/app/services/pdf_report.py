from datetime import datetime, timedelta, timezone
import io
from zoneinfo import ZoneInfo
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.ai.predictive_engine import compute_behaviour_and_risk
from app.models.models import DoseLog, Medication, Profile
from app.services.adherence import calculate_patient_adherence


NAVY = colors.HexColor("#0F2942")
TEAL = colors.HexColor("#0D9488")
LIGHT_BG = colors.HexColor("#F8FAFC")
BORDER = colors.HexColor("#CBD5E1")


def generate_doctor_summary_pdf(db: Session, patient_id: str, period: str = "weekly") -> bytes:
    patient = db.query(Profile).filter(Profile.id == patient_id).first()
    if not patient:
        raise ValueError("Patient not found")

    days = 7 if period == "weekly" else 30
    try:
        tz = ZoneInfo(patient.timezone or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")

    end_date = datetime.now(tz).date()
    start_date = end_date - timedelta(days=days - 1)

    logs = (
        db.query(DoseLog)
        .filter(
            DoseLog.patient_id == patient_id,
            DoseLog.local_date >= start_date,
            DoseLog.local_date <= end_date,
        )
        .order_by(DoseLog.scheduled_at.asc())
        .all()
    )
    meds = db.query(Medication).filter(Medication.patient_id == patient_id).all()
    med_map = {m.id: m for m in meds}

    taken = sum(1 for d in logs if d.status == "TAKEN")
    missed = sum(1 for d in logs if d.status == "MISSED")
    skipped = sum(1 for d in logs if d.status == "SKIPPED")
    eligible = taken + missed
    adh_pct = f"{round(taken / eligible * 100, 1)}%" if eligible > 0 else "No eligible doses"

    adherence_data = calculate_patient_adherence(db, patient_id)
    risk_data = compute_behaviour_and_risk(db, patient_id, persist=False)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleNavy", parent=styles["Heading1"], textColor=NAVY, fontSize=18, spaceAfter=4)
    sub_style = ParagraphStyle("Sub", parent=styles["Normal"], textColor=TEAL, fontSize=10, spaceAfter=12)
    h2_style = ParagraphStyle("H2", parent=styles["Heading2"], textColor=NAVY, fontSize=13, spaceBefore=10, spaceAfter=6)
    body_style = ParagraphStyle("Body", parent=styles["Normal"], fontSize=9.5, leading=13, textColor=colors.HexColor("#1E293B"))
    small_style = ParagraphStyle("Small", parent=styles["Normal"], fontSize=8, leading=11, textColor=colors.HexColor("#64748B"))

    story = []
    story.append(Paragraph("MediTrack AI — Doctor Visit Medication Summary", title_style))
    story.append(
        Paragraph(
            f"Reporting Period: {period.capitalize()} ({start_date.isoformat()} to {end_date.isoformat()}) | "
            f"Generated: {datetime.now(tz).strftime('%Y-%m-%d %H:%M %Z')}",
            sub_style,
        )
    )

    # Patient Info Table
    p_rows = [
        ["Patient Name", patient.full_name, "Timezone", patient.timezone],
        ["Email", patient.email, "Preferred Language", "Telugu / English" if patient.preferred_language == "te" else "English"],
        ["Phone", patient.phone or "Not provided", "Profile Type", "Synthetic Demo" if patient.is_demo else "Registered Patient"],
    ]
    p_tbl = Table(p_rows, colWidths=[35 * mm, 55 * mm, 35 * mm, 49 * mm])
    p_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(p_tbl)
    story.append(Spacer(1, 8))

    # Adherence Summary Metrics
    story.append(Paragraph("1. Adherence Summary", h2_style))
    summary_rows = [
        ["Adherence Percentage", "Taken Doses", "Missed Doses", "Skipped Doses", "Risk Support Score"],
        [adh_pct, str(taken), str(missed), str(skipped), f"{risk_data['risk_score']}/100 ({risk_data['risk_category']})"],
    ]
    s_tbl = Table(summary_rows, colWidths=[38 * mm, 30 * mm, 30 * mm, 30 * mm, 46 * mm])
    s_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(s_tbl)
    story.append(Spacer(1, 6))
    story.append(Paragraph(f"Formula note: {adherence_data['exclusion_policy']}", small_style))

    # Adherence Trend Bar Chart
    trend = adherence_data["daily_trend"][-7:] if period == "weekly" else adherence_data["daily_trend"]
    if trend:
        story.append(Paragraph("2. Daily Adherence Trend (%)", h2_style))
        drawing = Drawing(470, 140)
        chart = VerticalBarChart()
        chart.x = 35
        chart.y = 25
        chart.height = 95
        chart.width = 415
        vals = [t["adherence_percentage"] if t["adherence_percentage"] is not None else 0 for t in trend]
        chart.data = [vals]
        chart.bars[0].fillColor = TEAL
        chart.valueAxis.valueMin = 0
        chart.valueAxis.valueMax = 100
        chart.valueAxis.valueStep = 25
        chart.categoryAxis.categoryNames = [t["date"][5:] for t in trend]
        chart.categoryAxis.labels.fontSize = 7
        chart.categoryAxis.labels.angle = 30
        drawing.add(chart)
        drawing.add(String(35, 128, "0% indicates either no taken doses or no scheduled eligible doses on that day.", fontSize=7, fillColor=colors.grey))
        story.append(drawing)

    # Active Medication List
    story.append(Paragraph("3. Recorded Medications", h2_style))
    med_rows = [["Medication", "Strength", "Dosage Instructions", "Stock", "Status"]]
    for m in meds:
        med_rows.append(
            [
                m.name,
                m.strength or "-",
                m.dosage_instructions[:70],
                f"{m.current_stock:g}",
                m.status.capitalize(),
            ]
        )
    if len(med_rows) == 1:
        med_rows.append(["No medications recorded", "-", "-", "-", "-"])
    m_tbl = Table(med_rows, colWidths=[35 * mm, 22 * mm, 73 * mm, 20 * mm, 24 * mm])
    m_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT_BG),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(m_tbl)

    # Patterns & Insights
    story.append(Paragraph("4. Behavioural Observations & Missed-Dose Patterns", h2_style))
    story.append(Paragraph(f"<b>Summary:</b> {risk_data['explanation']}", body_style))
    for ins in risk_data["behaviour_profile"].get("insights", []):
        story.append(Paragraph(f"• {ins}", body_style))

    # Patient Notes from Dose Logs
    noted_logs = [d for d in logs if d.notes]
    if noted_logs:
        story.append(Paragraph("5. Patient Dose Notes", h2_style))
        for nl in noted_logs[-10:]:
            m_name = med_map[nl.medication_id].name if nl.medication_id in med_map else "Medication"
            story.append(Paragraph(f"• [{nl.local_date}] {m_name} ({nl.status}): {nl.notes}", body_style))

    story.append(Spacer(1, 12))
    story.append(
        Paragraph(
            "<b>Clinical Disclaimer:</b> This summary reflects patient-recorded dose confirmations and automated grace-period "
            "tracking from MediTrack AI. Risk scores are prototype adherence-support estimates, not medical diagnoses. "
            "Clinical decisions should always be made by a licensed physician.",
            small_style,
        )
    )

    doc.build(story)
    return buf.getvalue()
