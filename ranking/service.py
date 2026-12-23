"""Loopback experiment. No database credentials. Models are local, never downloaded on request."""
from pathlib import Path
from functools import lru_cache
from threading import Lock
import os
import lightgbm as lgb
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, FiniteFloat
from typing import Annotated

app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
root=Path(__file__).resolve().parent
ranker=lgb.Booster(model_str=(root/"simulation.lgb").read_text(encoding="utf8"))
lock=Lock()
Row=Annotated[list[FiniteFloat],Field(min_length=8,max_length=8)]
class Batch(BaseModel):
    rows:list[Row]=Field(min_length=1,max_length=200)

@app.post("/rank")
def rank(batch:Batch):
    with lock:
        parts=ranker.predict(np.asarray(batch.rows),pred_contrib=True,num_threads=2)
    return {"source":"simulation","features":ranker.feature_name(),
            "scores":parts.sum(axis=1).tolist(),"contributions":parts.tolist()}

class Search(BaseModel):
    query:str=Field(min_length=1,max_length=600)
    documents:list[Annotated[str,Field(max_length=600)]]=Field(min_length=1,max_length=200)

@lru_cache(maxsize=1)
def encoders():
    if not (os.getenv("BGE_ENCODER_DIR") and os.getenv("BGE_RERANKER_DIR")):
        raise HTTPException(503,"Semantic models disabled")
    from sentence_transformers import SentenceTransformer, CrossEncoder
    return (SentenceTransformer(os.environ["BGE_ENCODER_DIR"],local_files_only=True),
            CrossEncoder(os.environ["BGE_RERANKER_DIR"],local_files_only=True,max_length=256))

@app.post("/semantic")
def semantic(batch:Search):
    with lock:
        encoder,cross=encoders()
        vectors=encoder.encode([batch.query,*batch.documents],normalize_embeddings=True)
        dense=np.clip(vectors[1:]@vectors[0],0,1)
        top=np.argsort(-dense)[:20]
        from torch import nn
        rerank=cross.predict([(batch.query,batch.documents[i]) for i in top],
                              activation_fn=nn.Sigmoid(),batch_size=8)
        dense[top]=.5*dense[top]+.5*np.asarray(rerank).flatten()
    return {"scores":dense.tolist()}
