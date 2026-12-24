"""Train on query groups. Synthetic runs are research artifacts only."""
from pathlib import Path
import json
import numpy as np
import lightgbm as lgb

root=Path(__file__).resolve().parent
features="skills semantic challenges portfolio availability level reputation interest".split()
groups=json.loads((root/"private/simulation.json").read_text())
train,test=groups[:320],groups[320:]
def arrays(batch):
    rows=[r for q in batch for r in q["candidates"]]
    return np.array([r["x"] for r in rows]), np.array([r["label"] for r in rows]), [len(q["candidates"]) for q in batch]
x,y,n=arrays(train)
data=lgb.Dataset(x,label=y,group=n,feature_name=features)
model=lgb.train(dict(objective="lambdarank",metric="ndcg",learning_rate=.055,
    num_leaves=9,min_data_in_leaf=55,seed=412,deterministic=True,force_col_wise=True,
    num_threads=2,verbosity=-1),data,num_boost_round=60)
X,Y,N=arrays(test)
pred=model.predict(X,num_threads=2)
shap=model.predict(X,pred_contrib=True,num_threads=2)
assert np.allclose(shap.sum(axis=1),pred)
def metrics(scores,truth):
    ranks=truth[np.argsort(-np.asarray(scores),kind="stable")]
    relevant=ranks>=2
    dcg=lambda a: np.sum((2.**a[:10]-1)/np.log2(np.arange(2,12)))
    ideal=dcg(np.sort(truth)[::-1])
    return [relevant[:5].mean(),relevant[:10].sum()/max(1,relevant.sum()),
            dcg(ranks)/ideal if ideal else 0.,1/(1+relevant.argmax()) if relevant.any() else 0.]
report={"data":"synthetic","train_groups":len(train),"test_groups":len(test),
        "metrics":["P@5","Recall@10","NDCG@10","MRR"],"results":{},
        "mean_abs_tree_shap":dict(zip(features,np.abs(shap[:,:-1]).mean(axis=0).round(5).tolist()))}
for direction in ["student","company"]:
    result={}
    for method in ["doua","original","challenge","hybrid","lambdarank"]:
        values=[]
        for i,g in enumerate(test):
            if g["direction"]!=direction: continue
            sl=slice(i*20,(i+1)*20)
            scores=pred[sl] if method=="lambdarank" else [r[method] for r in g["candidates"]]
            values.append(metrics(scores,Y[sl]))
        result[method]=np.mean(values,axis=0).round(4).tolist()
    report["results"][direction]=result
(root/"metrics.json").write_text(json.dumps(report,indent=2))
(root/"simulation.lgb").write_text(model.model_to_string().rstrip()+"\n",encoding="utf8")
loaded=lgb.Booster(model_str=(root/"simulation.lgb").read_text(encoding="utf8"))
assert np.allclose(pred,loaded.predict(X,num_threads=2))
print(json.dumps(report))
