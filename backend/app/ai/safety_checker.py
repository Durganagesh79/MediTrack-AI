from collections import defaultdict
from sqlalchemy.orm import Session
from app.config import settings
from app.models.models import Medication, MedicationSafetyEntry


SAFETY_DISCLAIMER = (
    "Medication safety checks rely strictly on MediTrack AI's verified reference database entries "
    "(derived from FDA/DailyMed prescribing labels). Absence of a warning does NOT prove a combination is safe, "
    "and incomplete records cannot be fully checked. Never start, stop, or alter any medication without "
    "consulting your physician or pharmacist."
)


def run_medication_safety_check(db: Session, patient_id: str) -> dict:
    meds = (
        db.query(Medication)
        .filter(Medication.patient_id == patient_id, Medication.status == "active")
        .all()
    )
    catalog = db.query(MedicationSafetyEntry).filter(MedicationSafetyEntry.is_verified == True).all()  # noqa: E712

    catalog_by_token = {}
    for entry in catalog:
        catalog_by_token[entry.drug_name.lower()] = entry
        catalog_by_token[entry.generic_name.lower()] = entry
        for ing in (entry.active_ingredients or []):
            catalog_by_token[str(ing).lower()] = entry

    matched = []
    unverified_meds = []
    missing_info_warnings = []
    ingredient_owners = defaultdict(list)

    for med in meds:
        if not med.strength or not med.dosage_instructions:
            missing_info_warnings.append(
                {
                    "medication_id": med.id,
                    "medication_name": med.name,
                    "warning": "Incomplete medication details (missing strength or dosage instructions). Confirm details against your prescription.",
                }
            )

        tokens = [med.name.lower()]
        if med.generic_name:
            tokens.append(med.generic_name.lower())
        # Also check first word of brand/drug name (e.g. "Metformin 500" -> "metformin")
        tokens.append(med.name.lower().split()[0])

        entry = None
        for tok in tokens:
            if tok in catalog_by_token:
                entry = catalog_by_token[tok]
                break

        if not entry:
            unverified_meds.append(med.name)
            continue

        matched.append((med, entry))
        for ing in (entry.active_ingredients or []):
            ingredient_owners[str(ing).lower()].append(med.name)

    # 1. Duplicate active ingredient warnings
    duplicate_warnings = []
    for ing, owners in ingredient_owners.items():
        if len(owners) > 1:
            duplicate_warnings.append(
                {
                    "active_ingredient": ing,
                    "medications": owners,
                    "severity": "high",
                    "description": f"Multiple active medications contain '{ing}': {', '.join(owners)}. Confirm with your doctor to avoid duplicate therapy.",
                    "source": "Active Ingredient Cross-Check",
                }
            )

    # 2. Pairwise verified interaction warnings
    interaction_warnings = []
    seen_pairs = set()
    active_ingredients_set = set(ingredient_owners.keys())

    for med, entry in matched:
        for inter in (entry.interactions or []):
            target_ing = str(inter.get("with_ingredient", "")).lower()
            if target_ing in active_ingredients_set:
                pair_key = tuple(sorted([entry.drug_name.lower(), target_ing]))
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)
                other_meds = ", ".join(ingredient_owners[target_ing])
                interaction_warnings.append(
                    {
                        "medication_a": med.name,
                        "medication_b": other_meds,
                        "severity": inter.get("severity", "moderate"),
                        "description": inter.get("description", ""),
                        "source_name": entry.source_name,
                        "source_url": entry.source_url,
                    }
                )

    drug_notes = [
        {
            "medication_name": med.name,
            "generic_name": entry.generic_name,
            "drug_class": entry.drug_class,
            "warnings": entry.warnings,
            "source_name": entry.source_name,
            "source_url": entry.source_url,
        }
        for med, entry in matched
    ]

    check_status = "completed"
    limitation_note = None
    if unverified_meds:
        check_status = "partial"
        limitation_note = (
            f"Safety check could not be completed for {len(unverified_meds)} medication(s) not present in the verified local catalog: "
            f"{', '.join(unverified_meds)}."
        )
    if not settings.ENABLE_EXTERNAL_DRUG_API:
        ext_note = "External OpenFDA/RxNorm API lookup is disabled in this environment; using verified database catalog only."
        limitation_note = f"{limitation_note} {ext_note}".strip() if limitation_note else ext_note

    return {
        "status": check_status,
        "checked_medication_count": len(meds),
        "verified_medication_count": len(matched),
        "unverified_medications": unverified_meds,
        "interaction_warnings": interaction_warnings,
        "duplicate_ingredient_warnings": duplicate_warnings,
        "missing_info_warnings": missing_info_warnings,
        "medication_guidance_notes": drug_notes,
        "limitation_note": limitation_note,
        "disclaimer": SAFETY_DISCLAIMER,
    }
