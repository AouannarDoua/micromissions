from pathlib import Path
from typing import Literal
import json
import numpy as np
import pandas as pd
import joblib
from scipy.special import expit
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from importlib.metadata import version

ROOT = Path(__file__).resolve().parents[1] / 'models'
META = json.loads((ROOT / 'xai/model_metadata.json').read_text(encoding='utf-8'))
for package, expected in META['versions'].items():
    if version(package) != expected:
        raise RuntimeError(f'{package}: expected {expected}, installed {version(package)}')
MODEL = joblib.load(ROOT / 'logistic_regression.joblib')
REFERENCE = np.asarray(joblib.load(ROOT / 'xai/reference.joblib')).ravel()
PREP = MODEL.named_steps['preprocessing']
LR = MODEL.named_steps['model']
NAMES = PREP.get_feature_names_out()
FEATURES = META['features']
DEFAULTS = {'logo':5,'landing_page':7,'analyse_donnees':6,'traduction':3,'community_management':14,'maquette_ui':6,'redaction_web':4,'solution_ia':10}
LABELS = dict(zip(FEATURES, ['Type de mission','Niveau demandé','Délai accordé','Durée de référence','Nombre de livrables','Couverture des compétences','Disponibilité','Expérience','Autres missions actives','Écart de niveau','Historique de retard']))
app = FastAPI(title='MicroMissions — ML/XAI', version='0.1.0')

class Mission(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    mission_type: Literal['logo','landing_page','analyse_donnees','traduction','community_management','community_manager','maquette_ui','redaction_web','solution_ia']
    mission_level: Literal['debutant','confirme','expert']
    duration_days: int = Field(gt=0)
    default_days: int = Field(gt=0)
    deliverables_count: int = Field(ge=0)
    skill_coverage: float = Field(ge=0, le=1)
    availability_days: int = Field(ge=0)
    previous_missions: int = Field(ge=0)
    active_missions: int = Field(ge=0)
    level_gap: int = Field(ge=-2, le=2)
    previous_late_rate: float | None = Field(ge=0, le=1)

class Changes(BaseModel):
    model_config = ConfigDict(extra='forbid')
    duration_days: int | None = Field(default=None, gt=0)
    deliverables_count: int | None = Field(default=None, ge=1)
    active_missions: int | None = Field(default=None, ge=0)
    availability_days: int | None = Field(default=None, ge=0)

class Simulation(BaseModel):
    mission: Mission
    changes: Changes

def group(name):
    name = name.split('__',1)[1]
    if name.startswith('missingindicator_'): return name.removeprefix('missingindicator_')
    for key in ('mission_type','mission_level'):
        if name.startswith(key+'_'): return key
    return name

def analyze(mission):
    values = mission.model_dump()
    if values['mission_type'] == 'community_manager': values['mission_type'] = 'community_management'
    if values['default_days'] != DEFAULTS[values['mission_type']]:
        raise HTTPException(422, 'Durée de référence incompatible avec le type de mission')
    if values['previous_missions'] == 0 and values['previous_late_rate'] is not None:
        raise HTTPException(422, 'Sans historique, previous_late_rate doit être null')
    warnings = []
    for name, bounds in META['training_ranges'].items():
        v = values[name]
        if v is not None and not bounds['min'] <= v <= bounds['max']:
            warnings.append(f'{name}: hors plage du train')
    if values['previous_late_rate'] is None and values['previous_missions'] > 0:
        warnings.append('Historique de ponctualité indisponible malgré une expérience déclarée')
    if values['level_gap'] == 2: warnings.append('Couple de niveaux absent du dataset simulé')
    x = pd.DataFrame([values], columns=FEATURES)
    x['previous_late_rate'] = x['previous_late_rate'].astype(float)
    transformed = PREP.transform(x)[0]
    contributions = LR.coef_[0]*(transformed-REFERENCE)
    base = float(LR.intercept_[0]+LR.coef_[0]@REFERENCE)
    p = float(MODEL.predict_proba(x)[0,1])
    reconstructed = float(expit(base+contributions.sum()))
    if not np.isclose(p,reconstructed,atol=1e-10): raise RuntimeError('Reconstruction XAI incohérente')
    grouped = {k:0.0 for k in FEATURES}
    for name,c in zip(NAMES,contributions): grouped[group(name)] += float(c)
    return {'probability_late':p,'probability_on_time':1-p,'reference_log_odds':base,'reference_probability':float(expit(base)), 'reconstruction_exact':True,'contribution_unit':'log_odds','contributions':[{'feature':k,'label':LABELS[k],'value':values[k],'contribution':v} for k,v in sorted(grouped.items(),key=lambda kv:abs(kv[1]),reverse=True)], 'warnings':warnings,'data_source':'synthetic','validated_on_real_data':False,'notice':'Estimation expérimentale, non validée sur des missions réelles. Ne pas utiliser pour exclure des candidats.'}

@app.get('/health')
def health():
    return {'status':'ok','model':META['model'],'versions':META['versions'],'validated_on_real_data':False}

@app.post('/predict')
@app.post('/explain')
def predict(mission: Mission): return analyze(mission)

@app.post('/simulate')
def simulate(request: Simulation):
    before = analyze(request.mission)
    modified = Mission.model_validate({**request.mission.model_dump(), **request.changes.model_dump(exclude_none=True)})
    after = analyze(modified)
    return {'before':before,'after':after,'delta_probability':after['probability_late']-before['probability_late'],'notice':'Scénario hypothétique, pas une preuve causale.'}

@app.get('/global-explanations')
def global_explanations(): return json.loads((ROOT/'xai/global_explanations.json').read_text(encoding='utf-8'))

@app.get('/metrics')
def metrics():
    return {'validation':pd.read_csv(ROOT/'validation_results.csv').to_dict('records'),'test':pd.read_csv(ROOT/'test_results.csv').to_dict('records'),'data_source':'synthetic'}
