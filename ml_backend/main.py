import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = Path(os.getenv("MODELS_DIR", str(BASE_DIR)))

MODEL_FILES = {
    "classifier": "healthshield_classifier.pkl",
    "regressor": "healthshield_regressor.pkl",
    "scaler": "healthshield_scaler.pkl",
    "label_encoder": "healthshield_label_encoder.pkl",
}
SAMPLE_DATA_FILE = "healthshield_sample_data.csv"

CANONICAL_FEATURE_ORDER = [
    "temperature",
    "rainfall",
    "humidity",
    "water_supply_interruptions",
    "mosquito_activity_index",
    "fever_cases",
    "diarrhoea_cases",
    "vomiting_cases",
    "population_density",
    "historical_avg_fever_cases",
]

FEATURE_ALIASES: Dict[str, List[str]] = {
    "temperature": ["temperature", "temp", "temperature_c", "avg_temperature"],
    "rainfall": ["rainfall", "rainfall_mm", "precipitation", "rainfall_24h"],
    "humidity": ["humidity", "relative_humidity", "humidity_pct"],
    "water_supply_interruptions": [
        "water_supply_interruptions",
        "water_supply_interruption",
        "water_disruptions",
        "water_interruptions",
    ],
    "mosquito_activity_index": [
        "mosquito_activity_index",
        "mosquito_index",
        "vector_index",
    ],
    "fever_cases": ["fever_cases", "fever_count", "fever"],
    "diarrhoea_cases": [
        "diarrhoea_cases",
        "diarrhea_cases",
        "diarrhoea_count",
        "diarrhea_count",
    ],
    "vomiting_cases": ["vomiting_cases", "vomiting_count", "vomiting"],
    "population_density": ["population_density", "pop_density", "density"],
    "historical_avg_fever_cases": [
        "historical_avg_fever_cases",
        "historical_average_fever_cases",
        "hist_avg_fever_cases",
        "avg_fever_cases",
        "historical_fever_avg",
    ],
}

FEATURE_LABELS: Dict[str, str] = {
    "temperature": "Ambient temperature (°C)",
    "rainfall": "Recent rainfall (mm)",
    "humidity": "Relative humidity (%)",
    "water_supply_interruptions": "Water supply interruptions",
    "mosquito_activity_index": "Mosquito activity index",
    "fever_cases": "Reported fever cases",
    "diarrhoea_cases": "Reported diarrhoea cases",
    "vomiting_cases": "Reported vomiting cases",
    "population_density": "Neighbourhood population density",
    "historical_avg_fever_cases": "Historical average fever baseline",
}

model_registry: Dict[str, Any] = {
    "classifier": None,
    "regressor": None,
    "scaler": None,
    "label_encoder": None,
    "sample_df": None,
    "feature_names": CANONICAL_FEATURE_ORDER,
    "load_errors": [],
    "loaded_at": None,
}


def _normalize_col(name: str) -> str:
    return "".join(ch if ch.isalnum() else "_" for ch in name.strip().lower()).strip("_")


def _resolve_canonical_name(raw_col: str) -> Optional[str]:
    norm = _normalize_col(raw_col)
    for canonical, aliases in FEATURE_ALIASES.items():
        if norm == canonical or norm in [_normalize_col(a) for a in aliases]:
            return canonical
    return None


def load_artifacts() -> None:
    errors: List[str] = []
    for key, filename in MODEL_FILES.items():
        path = MODELS_DIR / filename
        if not path.exists():
            errors.append(f"Missing required model file: {path}")
            model_registry[key] = None
        else:
            try:
                model_registry[key] = joblib.load(path)
            except Exception as exc:
                errors.append(f"Failed to load {filename}: {exc}")
                model_registry[key] = None

    sample_path = MODELS_DIR / SAMPLE_DATA_FILE
    if sample_path.exists():
        try:
            model_registry["sample_df"] = pd.read_csv(sample_path)
        except Exception as exc:
            errors.append(f"Failed to load {SAMPLE_DATA_FILE}: {exc}")
            model_registry["sample_df"] = None
    else:
        model_registry["sample_df"] = None

    # Determine expected feature ordering from fitted scaler / classifier / regressor
    expected_features: Optional[List[str]] = None
    for artifact_key in ("scaler", "classifier", "regressor"):
        art = model_registry.get(artifact_key)
        if art is not None and hasattr(art, "feature_names_in_"):
            expected_features = [str(c) for c in list(art.feature_names_in_)]
            break

    model_registry["feature_names"] = expected_features or CANONICAL_FEATURE_ORDER
    model_registry["load_errors"] = errors
    model_registry["loaded_at"] = datetime.now(timezone.utc).isoformat()


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_artifacts()
    yield


app = FastAPI(
    title="HealthHorizon ML Prediction API",
    description=(
        "FastAPI inference service serving trained XGBoost risk classifier, "
        "Random Forest risk score regressor, StandardScaler, and LabelEncoder "
        "for neighbourhood early-warning investigation prioritisation."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

allowed_origins = os.getenv("CORS_ALLOW_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins if o.strip()] or ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictionInput(BaseModel):
    neighbourhood_id: str = Field(..., min_length=1, max_length=128)
    temperature: float = Field(..., ge=-20, le=65)
    rainfall: float = Field(..., ge=0, le=1500)
    humidity: float = Field(..., ge=0, le=100)
    water_supply_interruptions: float = Field(..., ge=0, le=500)
    mosquito_activity_index: float = Field(..., ge=0, le=100)
    fever_cases: float = Field(..., ge=0, le=10000)
    diarrhoea_cases: float = Field(..., ge=0, le=10000)
    vomiting_cases: float = Field(..., ge=0, le=10000)
    population_density: float = Field(..., ge=0, le=200000)
    historical_avg_fever_cases: float = Field(..., ge=0, le=10000)


class BatchPredictionRequest(BaseModel):
    items: List[PredictionInput]


class ContributingFactor(BaseModel):
    feature: str
    label: str
    value: float
    importance_pct: float
    direction: str


class PredictionResponse(BaseModel):
    neighbourhood_id: str
    predicted_risk_category: str
    normalized_classification: str
    predicted_risk_score: float
    investigation_priority: str
    recommended_preventive_action: str
    class_probabilities: Dict[str, float]
    contributing_factors: List[ContributingFactor]
    model_metadata: Dict[str, Any]


def _normalize_classification(raw_label: str) -> str:
    low = raw_label.strip().lower()
    if "high" in low or "critical" in low or "severe" in low:
        return "High priority"
    if "elevated" in low or "medium" in low or "moderate" in low:
        return "Elevated"
    if "watch" in low:
        return "Watch"
    return "Normal"


def _derive_investigation_priority(normalized_cls: str, score: float) -> str:
    if normalized_cls == "High priority" or score >= 75:
        return "Immediate Dispatch (High Priority)"
    if normalized_cls == "Elevated" or score >= 55:
        return "Urgent Field Verification (Within 24h)"
    if normalized_cls == "Watch" or score >= 30:
        return "Targeted Ward Watch (48h Review)"
    return "Routine Baseline Monitoring"


def _derive_preventive_action(payload: PredictionInput, normalized_cls: str, score: float) -> str:
    gi_load = payload.diarrhoea_cases + payload.vomiting_cases
    fever_ratio = payload.fever_cases / max(1.0, payload.historical_avg_fever_cases)

    if normalized_cls in ("High priority", "Elevated") or score >= 55:
        if payload.water_supply_interruptions >= 1 and gi_load >= 3:
            return (
                "Dispatch municipal water quality testing (residual chlorine & coliform checks), "
                "inspect damaged supply valves, and verify UPHC ORS stock for potential GI cluster."
            )
        if payload.mosquito_activity_index >= 5 or (fever_ratio >= 1.6 and payload.rainfall >= 15):
            return (
                "Initiate vector-control larviciding and source-reduction inspection in waterlogged "
                "lanes, and alert sentinel clinics for febrile cluster verification."
            )
        if gi_load > payload.fever_cases:
            return (
                "Conduct rapid household sanitation and drinking-water inspection, plus community "
                "hygiene advisory for elevated gastrointestinal symptom reports."
            )
        return (
            "Assign health officer for rapid field verification, confirm OPD trend alignment at "
            "nearest UPHC, and monitor 48-hour symptom trajectory."
        )

    if normalized_cls == "Watch" or score >= 30:
        if payload.water_supply_interruptions >= 1:
            return (
                "Verify water pressure stability and drainage clearance in affected pockets; "
                "keep ward under active 48-hour surveillance review."
            )
        return (
            "Increase sentinel clinic reporting checks and monitor community symptom cadence "
            "against ward historical baseline."
        )

    return "Continue routine neighbourhood surveillance and weekly environmental baseline monitoring."


def _build_feature_row(payload: PredictionInput, feature_names: List[str]) -> pd.DataFrame:
    canonical_values = {
        "temperature": float(payload.temperature),
        "rainfall": float(payload.rainfall),
        "humidity": float(payload.humidity),
        "water_supply_interruptions": float(payload.water_supply_interruptions),
        "mosquito_activity_index": float(payload.mosquito_activity_index),
        "fever_cases": float(payload.fever_cases),
        "diarrhoea_cases": float(payload.diarrhoea_cases),
        "vomiting_cases": float(payload.vomiting_cases),
        "population_density": float(payload.population_density),
        "historical_avg_fever_cases": float(payload.historical_avg_fever_cases),
    }

    row: Dict[str, float] = {}
    for col in feature_names:
        resolved = _resolve_canonical_name(col)
        if resolved and resolved in canonical_values:
            row[col] = canonical_values[resolved]
        else:
            row[col] = 0.0
    return pd.DataFrame([row], columns=feature_names)


def _compute_contributing_factors(
    feature_names: List[str],
    raw_df: pd.DataFrame,
    scaled_arr: np.ndarray,
    classifier: Any,
    regressor: Any,
) -> List[ContributingFactor]:
    imp_clf = getattr(classifier, "feature_importances_", None)
    imp_reg = getattr(regressor, "feature_importances_", None)

    n_feats = len(feature_names)
    weights = np.ones(n_feats, dtype=float) / max(1, n_feats)
    if imp_clf is not None and imp_reg is not None and len(imp_clf) == n_feats and len(imp_reg) == n_feats:
        weights = 0.5 * np.asarray(imp_clf, dtype=float) + 0.5 * np.asarray(imp_reg, dtype=float)
    elif imp_clf is not None and len(imp_clf) == n_feats:
        weights = np.asarray(imp_clf, dtype=float)
    elif imp_reg is not None and len(imp_reg) == n_feats:
        weights = np.asarray(imp_reg, dtype=float)

    weight_sum = float(np.sum(weights)) or 1.0
    norm_weights = weights / weight_sum

    factors: List[ContributingFactor] = []
    for idx, col in enumerate(feature_names):
        canonical = _resolve_canonical_name(col) or col
        z_val = float(scaled_arr[0][idx]) if scaled_arr.shape[1] > idx else 0.0
        raw_val = float(raw_df.iloc[0, idx])
        impact_score = float(norm_weights[idx] * (1.0 + abs(z_val)))
        direction = "elevated" if z_val > 0.35 else ("below_baseline" if z_val < -0.35 else "nominal")
        factors.append(
            ContributingFactor(
                feature=canonical,
                label=FEATURE_LABELS.get(canonical, col),
                value=round(raw_val, 2),
                importance_pct=round(float(norm_weights[idx] * 100.0), 1),
                direction=direction,
            )
        )
        factors[-1].__dict__["_sort_key"] = impact_score

    factors.sort(key=lambda f: f.__dict__.get("_sort_key", f.importance_pct), reverse=True)
    for f in factors:
        f.__dict__.pop("_sort_key", None)
    return factors[:5]


def _run_inference(payload: PredictionInput) -> PredictionResponse:
    classifier = model_registry["classifier"]
    regressor = model_registry["regressor"]
    scaler = model_registry["scaler"]
    label_encoder = model_registry["label_encoder"]

    if any(m is None for m in (classifier, regressor, scaler, label_encoder)):
        raise HTTPException(
            status_code=503,
            detail=(
                "ML model artifacts are not loaded on the FastAPI server. "
                + "; ".join(model_registry.get("load_errors") or ["Upload .pkl files to server."])
            ),
        )

    feature_names: List[str] = model_registry["feature_names"]
    raw_df = _build_feature_row(payload, feature_names)

    # Apply fitted scaler
    try:
        scaled = scaler.transform(raw_df)
    except Exception:
        scaled = scaler.transform(raw_df.to_numpy())

    # XGBoost classifier prediction + probabilities
    pred_encoded = classifier.predict(scaled)
    raw_label = str(label_encoder.inverse_transform(pred_encoded)[0])

    class_probs: Dict[str, float] = {}
    if hasattr(classifier, "predict_proba"):
        probs = classifier.predict_proba(scaled)[0]
        class_labels = [str(c) for c in label_encoder.classes_]
        for cls_name, p in zip(class_labels, probs):
            class_probs[cls_name] = round(float(p), 4)

    # Random Forest regressor score prediction (clamped 0-100)
    raw_score = float(regressor.predict(scaled)[0])
    predicted_score = round(max(0.0, min(100.0, raw_score)), 1)

    normalized_cls = _normalize_classification(raw_label)
    priority = _derive_investigation_priority(normalized_cls, predicted_score)
    action = _derive_preventive_action(payload, normalized_cls, predicted_score)
    factors = _compute_contributing_factors(feature_names, raw_df, scaled, classifier, regressor)

    return PredictionResponse(
        neighbourhood_id=payload.neighbourhood_id,
        predicted_risk_category=raw_label,
        normalized_classification=normalized_cls,
        predicted_risk_score=predicted_score,
        investigation_priority=priority,
        recommended_preventive_action=action,
        class_probabilities=class_probs,
        contributing_factors=factors,
        model_metadata={
            "classifier_model": type(classifier).__name__,
            "regressor_model": type(regressor).__name__,
            "scaler_model": type(scaler).__name__,
            "predicted_at": datetime.now(timezone.utc).isoformat(),
            "note": "Early-warning investigation prioritisation score (not a clinical diagnosis).",
        },
    )


@app.get("/health")
def health_check() -> Dict[str, Any]:
    loaded = {
        k: model_registry[k] is not None
        for k in ("classifier", "regressor", "scaler", "label_encoder")
    }
    all_loaded = all(loaded.values())
    label_encoder = model_registry["label_encoder"]
    sample_df = model_registry["sample_df"]

    return {
        "status": "ready" if all_loaded else "models_missing",
        "models_loaded": all_loaded,
        "artifacts": loaded,
        "classifier_type": (
            type(model_registry["classifier"]).__name__
            if model_registry["classifier"] is not None
            else None
        ),
        "regressor_type": (
            type(model_registry["regressor"]).__name__
            if model_registry["regressor"] is not None
            else None
        ),
        "expected_features": model_registry["feature_names"],
        "classes": [str(c) for c in label_encoder.classes_] if label_encoder is not None else [],
        "sample_rows_available": int(len(sample_df)) if sample_df is not None else 0,
        "errors": model_registry["load_errors"],
        "loaded_at": model_registry["loaded_at"],
    }


@app.post("/predict", response_model=PredictionResponse)
def predict_single(payload: PredictionInput) -> PredictionResponse:
    return _run_inference(payload)


@app.post("/predict/batch")
def predict_batch(request: BatchPredictionRequest) -> Dict[str, Any]:
    results = [_run_inference(item) for item in request.items]
    return {
        "count": len(results),
        "predictions": results,
    }


@app.get("/sample-data")
def get_sample_data(limit: int = 25) -> Dict[str, Any]:
    sample_df: Optional[pd.DataFrame] = model_registry.get("sample_df")
    if sample_df is None:
        raise HTTPException(
            status_code=404,
            detail=f"{SAMPLE_DATA_FILE} was not found in {MODELS_DIR} on the FastAPI server.",
        )

    subset = sample_df.head(max(1, min(limit, 200)))
    rows: List[Dict[str, Any]] = []
    for idx, rec in subset.iterrows():
        mapped: Dict[str, Any] = {
            "row_index": int(idx),
            "is_synthetic_colab_demo": True,
        }
        # Map known columns cleanly
        for col, val in rec.items():
            norm = _normalize_col(str(col))
            resolved = _resolve_canonical_name(str(col))
            if resolved:
                mapped[resolved] = float(val) if pd.notna(val) else 0.0
            elif norm in ("neighbourhood_id", "neighborhood_id", "ward_id", "id"):
                mapped["neighbourhood_id"] = str(val)
            elif norm in ("risk_category", "risk_label", "target_category", "label"):
                mapped["ground_truth_category"] = str(val)
            elif norm in ("risk_score", "target_score", "score"):
                mapped["ground_truth_score"] = float(val) if pd.notna(val) else None
        if "neighbourhood_id" not in mapped:
            mapped["neighbourhood_id"] = f"colab_ward_{idx + 1}"
        rows.append(mapped)

    return {
        "source_file": SAMPLE_DATA_FILE,
        "is_synthetic_colab_demo": True,
        "total_rows": int(len(sample_df)),
        "returned_rows": len(rows),
        "rows": rows,
    }
