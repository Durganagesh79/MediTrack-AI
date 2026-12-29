import hashlib
import os
import re
from pathlib import Path
from typing import Optional
from PIL import Image, ImageEnhance, ImageOps
import pdfplumber
import pypdfium2 as pdfium
import pytesseract

from app.config import settings

if settings.TESSERACT_CMD and os.path.exists(settings.TESSERACT_CMD):
    pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD


STRENGTH_RE = re.compile(r"\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%))\b", re.IGNORECASE)
DURATION_RE = re.compile(r"\b(?:for\s+)?(\d{1,3})\s*(days?|weeks?|months?)\b", re.IGNORECASE)
DOCTOR_RE = re.compile(r"\b(Dr\.?\s+[A-Z][a-zA-Z.\s]{2,40})", re.IGNORECASE)

FREQ_PATTERNS = [
    (re.compile(r"\b(1-0-1|BD|BID|twice\s+daily|2\s*times\s*(?:a\s*)?day)\b", re.IGNORECASE), "twice_daily", ["08:30", "20:30"]),
    (re.compile(r"\b(1-1-1|TID|TDS|thrice\s+daily|3\s*times\s*(?:a\s*)?day)\b", re.IGNORECASE), "thrice_daily", ["08:00", "14:00", "20:30"]),
    (re.compile(r"\b(1-0-0|OD|once\s+daily|every\s+morning|morning)\b", re.IGNORECASE), "daily", ["08:30"]),
    (re.compile(r"\b(0-0-1|HS|bedtime|at\s+night|night)\b", re.IGNORECASE), "daily", ["21:30"]),
]


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _preprocess_image(img: Image.Image) -> Image.Image:
    gray = ImageOps.grayscale(img)
    # Upscale small scans to improve Tesseract accuracy
    if gray.width < 1200:
        scale = 1200 / max(1, gray.width)
        gray = gray.resize((int(gray.width * scale), int(gray.height * scale)), Image.Resampling.LANCZOS)
    enhanced = ImageEnhance.Contrast(gray).enhance(1.6)
    return enhanced


def _ocr_pil_image(img: Image.Image) -> tuple[str, float]:
    proc = _preprocess_image(img)
    data = pytesseract.image_to_data(proc, output_type=pytesseract.Output.DICT)
    words = []
    confs = []
    for txt, conf in zip(data.get("text", []), data.get("conf", [])):
        t = (txt or "").strip()
        if t:
            words.append(t)
        try:
            c = float(conf)
            if c >= 0:
                confs.append(c)
        except Exception:
            pass
    raw_text = pytesseract.image_to_string(proc)
    avg_conf = round(sum(confs) / len(confs), 2) if confs else 0.0
    return raw_text.strip(), avg_conf


def extract_text_from_file(file_path: Path, mime_type: str) -> dict:
    """Extracts text from JPG/PNG or PDF (digital text first, falling back to rendered page OCR)."""
    try:
        if mime_type == "application/pdf":
            digital_chunks = []
            with pdfplumber.open(str(file_path)) as pdf:
                for page in pdf.pages[:5]:
                    txt = (page.extract_text() or "").strip()
                    if txt:
                        digital_chunks.append(txt)
            if digital_chunks:
                return {
                    "text": "\n".join(digital_chunks),
                    "confidence": 95.0,
                    "engine": "pdfplumber_digital_text",
                }
            # Scanned PDF fallback via pypdfium2 + Tesseract
            pdf_doc = pdfium.PdfDocument(str(file_path))
            page_texts = []
            page_confs = []
            for idx in range(min(3, len(pdf_doc))):
                page = pdf_doc[idx]
                bitmap = page.render(scale=2.0)
                pil_img = bitmap.to_pil()
                txt, conf = _ocr_pil_image(pil_img)
                if txt:
                    page_texts.append(txt)
                    page_confs.append(conf)
            avg_conf = round(sum(page_confs) / len(page_confs), 2) if page_confs else 0.0
            return {
                "text": "\n".join(page_texts),
                "confidence": avg_conf,
                "engine": "tesseract_pdf_ocr",
            }
        else:
            with Image.open(file_path) as img:
                txt, conf = _ocr_pil_image(img)
                return {
                    "text": txt,
                    "confidence": conf,
                    "engine": "tesseract_image_ocr",
                }
    except Exception as exc:
        return {
            "text": "",
            "confidence": 0.0,
            "engine": "ocr_error",
            "error": str(exc),
        }


def parse_prescription_text(raw_text: str, base_confidence: float) -> dict:
    """
    Parses extracted text into candidate medicine entries without inventing missing fields.
    """
    doctor_match = DOCTOR_RE.search(raw_text)
    doctor_name = doctor_match.group(1).strip() if doctor_match else None

    items = []
    seen_names = set()
    med_prefixes = ("tab", "tab.", "tablet", "cap", "cap.", "capsule", "syp", "syrup", "rx", "inj")

    for raw_line in raw_text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if len(line) < 4:
            continue
        low = line.lower()

        has_strength = STRENGTH_RE.search(line)
        has_prefix = any(low.startswith(p + " ") or low.startswith(p + ".") for p in med_prefixes)
        has_freq = any(pat.search(line) for pat, _, _ in FREQ_PATTERNS)

        if not (has_strength or has_prefix or has_freq):
            continue

        # Clean medicine name candidate
        cleaned = re.sub(r"^(?:tab\.?|tablet|cap\.?|capsule|syp\.?|syrup|inj\.?|rx[:\s]*|\d+[.)]\s*)", "", line, flags=re.IGNORECASE).strip()
        strength = has_strength.group(1).strip() if has_strength else None

        # Name is text before strength or frequency markers
        name_part = cleaned
        if strength and strength in name_part:
            name_part = name_part.split(strength)[0].strip(" -,:;")
        else:
            name_part = re.split(r"\b(?:1-0-1|1-1-1|1-0-0|0-0-1|OD|BD|BID|TID|TDS|HS|once|twice|thrice|take|for)\b", name_part, maxsplit=1, flags=re.IGNORECASE)[0].strip(" -,:;")

        if not name_part or len(name_part) < 2:
            continue
        if name_part.lower() in seen_names:
            continue
        seen_names.add(name_part.lower())

        freq_label = None
        sched_times = []
        for pat, f_label, times in FREQ_PATTERNS:
            m = pat.search(line)
            if m:
                freq_label = f_label
                sched_times = times
                break

        dur_match = DURATION_RE.search(line)
        duration_days: Optional[int] = None
        if dur_match:
            val = int(dur_match.group(1))
            unit = dur_match.group(2).lower()
            if "week" in unit:
                duration_days = val * 7
            elif "month" in unit:
                duration_days = val * 30
            else:
                duration_days = val

        # Never invent missing dosage instructions; keep raw matched line snippet if instructions exist, else None
        dosage_instructions = line if (has_freq or "take" in low or "after" in low or "before" in low) else None

        items.append(
            {
                "name": name_part[:120],
                "strength": strength,
                "dosage_instructions": dosage_instructions,
                "frequency": freq_label,
                "duration_days": duration_days,
                "scheduled_times": sched_times or ["08:30"],
                "confidence": base_confidence,
                "needs_review": True,
            }
        )

    warnings = []
    if not raw_text.strip():
        warnings.append("No readable text could be extracted. Please upload a clearer image/PDF or enter medicines manually.")
    elif base_confidence < 55:
        warnings.append(f"Low OCR confidence ({base_confidence}%). Carefully verify all extracted fields before confirming.")
    if raw_text.strip() and not items:
        warnings.append("Text was extracted, but structured medicine lines could not be confidently separated. Please add/edit items manually.")

    return {
        "doctor_name": doctor_name,
        "items": items,
        "warnings": warnings,
    }
