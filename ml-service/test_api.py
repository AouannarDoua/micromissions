import json
from urllib.request import Request, urlopen
mission = dict(mission_type='redaction_web',mission_level='debutant',duration_days=3,default_days=4,deliverables_count=7,skill_coverage=.66,availability_days=21,previous_missions=3,active_missions=3,level_gap=0,previous_late_rate=0.0)
req = Request('http://127.0.0.1:8000/predict',data=json.dumps(mission).encode(),headers={'Content-Type':'application/json'})
with urlopen(req) as response: result=json.load(response)
print(json.dumps(result,indent=2,ensure_ascii=False))
assert abs(result['probability_late']-0.7973343760349397)<1e-7
assert result['reconstruction_exact']
print('Test mission 704 OK')
