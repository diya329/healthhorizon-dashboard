# HealthHorizon Python ML Prediction Service (FastAPI)

This FastAPI service loads your Google Colab-trained model artifacts using `joblib` and serves live early-warning investigation prioritisation predictions for the **HealthHorizon** frontend dashboard.

## 1. Required Colab Files to Place in `/ml_backend/`

Place all five files exported from Google Colab directly inside this `ml_backend/` folder alongside `main.py`:

1. `healthshield_classifier.pkl` (Trained XGBoost Classifier)
2. `healthshield_regressor.pkl` (Trained Random Forest Regressor)
3. `healthshield_scaler.pkl` (Fitted feature scaler)
4. `healthshield_label_encoder.pkl` (Fitted target label encoder)
5. `healthshield_sample_data.csv` (Colab synthetic demonstration dataset)

> Tip: Keep the scikit-learn and xgboost versions in `requirements.txt` aligned with your Colab training environment (`python -c "import sklearn, xgboost; print(sklearn.__version__, xgboost.__version__)"`) if unpickling raises version warnings.

---

## 2. Run & Test Locally

```bash
cd ml_backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### Verify Health & Prediction Endpoints with `curl`

1. Check loaded `.pkl` models:
```bash
curl http://localhost:8000/health
```
Confirm `"models_loaded": true`, `"classifier_type": "XGBClassifier"`, and `"regressor_type": "RandomForestRegressor"`.

2. Test `/predict`:
```bash
curl -X POST http://localhost:8000/predict \
  -H "Content-Type: application/json" \
  -d '{
    "neighbourhood_id": "nb_khajrana",
    "temperature": 29.4,
    "rainfall": 34.2,
    "humidity": 81,
    "water_supply_interruptions": 3,
    "mosquito_activity_index": 7.5,
    "fever_cases": 14,
    "diarrhoea_cases": 19,
    "vomiting_cases": 9,
    "population_density": 24500,
    "historical_avg_fever_cases": 4.2
  }'
```

---

## 3. Deploy to Cloud (Render / Railway / Google Cloud Run)

### Option A: Google Cloud Run (Recommended)
```bash
cd ml_backend
gcloud run deploy healthhorizon-ml-api \
  --source . \
  --platform managed \
  --region asia-southeast1 \
  --allow-unauthenticated
```
Copy the resulting HTTPS service URL (e.g. `https://healthhorizon-ml-api-xxxx.a.run.app`).

### Option B: Render Web Service
1. Push your repository (with the 5 Colab files inside `ml_backend/`) to GitHub.
2. Create a **New Web Service** on Render pointing to **Root Directory**: `ml_backend`.
3. **Build Command**: `pip install -r requirements.txt`
4. **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. Copy the HTTPS URL Render provides (e.g. `https://healthhorizon-ml.onrender.com`).

---

## 4. Connect to HealthHorizon Frontend

1. **Via Environment Variable** (recommended for hosted builds):
   Set `VITE_ML_API_URL=https://your-fastapi-url` in `.env` or your hosting environment settings (see `.env.example`). No API secrets or credentials are placed in frontend code.
2. **Or Live in the UI**:
   Open **Settings → FastAPI ML Backend Integration** inside HealthHorizon, paste your deployed HTTPS URL (or `http://localhost:8000` for local testing), and click **Test & Save ML Endpoint**.
3. Open **Risk Intelligence** or **Overview** to confirm live XGBoost + Random Forest predictions, contributing factors, map updates, and risk distribution charts.
