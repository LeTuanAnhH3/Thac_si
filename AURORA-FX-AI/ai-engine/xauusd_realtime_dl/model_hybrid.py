"""Three-tier hybrid model: PyTorch CNN-BiLSTM -> LightGBM -> calibrated probabilities."""
from __future__ import annotations
import json, logging
from pathlib import Path
from typing import Any
import numpy as np
LOGGER=logging.getLogger(__name__)

class SequenceEncoder:
    def __init__(self,input_size:int,sequence_length:int=64,epochs:int=8):
        self.input_size=input_size;self.sequence_length=sequence_length;self.epochs=epochs;self.available=False
        try:
            import torch
            import torch.nn as nn
            class Net(nn.Module):
                def __init__(self,f:int):
                    super().__init__();self.c1=nn.Conv1d(f,32,3,padding=1);self.c2=nn.Conv1d(32,64,3,padding=1);self.lstm=nn.LSTM(64,32,batch_first=True,bidirectional=True);self.head=nn.Linear(64,3)
                def forward(self,x):
                    x=torch.relu(self.c1(x.transpose(1,2)));x=torch.relu(self.c2(x));x=x.transpose(1,2);_,(h,_)=self.lstm(x);return self.head(torch.cat((h[-2],h[-1]),1))
            self.torch=torch;self.net=Net(input_size);self.available=True
        except ImportError:LOGGER.warning("PyTorch unavailable; deterministic prior fallback.")
    def fit(self,x:np.ndarray,y:np.ndarray)->None:
        self.mean=x.mean((0,1));self.std=x.std((0,1));self.std[self.std==0]=1
        self.class_prior=np.bincount(y.astype(int),minlength=3)/max(1,len(y))
        if not self.available:return
        t=self.torch.tensor((x-self.mean)/self.std,dtype=self.torch.float32);y_t=self.torch.tensor(y.astype(int),dtype=self.torch.long)
        opt=self.torch.optim.Adam(self.net.parameters(),lr=.001);loss_fn=self.torch.nn.CrossEntropyLoss();self.net.train()
        for _ in range(self.epochs):
            opt.zero_grad();loss=loss_fn(self.net(t),y_t);loss.backward();opt.step()
        self.net.eval()
    def predict_proba(self,x:np.ndarray)->np.ndarray:
        if not self.available:return getattr(self,"class_prior",np.array([1/3,1/3,1/3])).copy()
        z=(x-self.mean)/self.std;t=self.torch.tensor(z[None,:,:],dtype=self.torch.float32)
        with self.torch.no_grad():return self.torch.softmax(self.net(t),1)[0].numpy()

class LightGBMContextModel:
    def __init__(self):self.available=False
    def fit(self,x:np.ndarray,y:np.ndarray)->None:
        try:
            import lightgbm
            self.model=lightgbm.LGBMClassifier(n_estimators=150,num_leaves=31,verbose=-1).fit(x,y);self.available=True
        except ImportError as exc:raise RuntimeError("LightGBM chưa cài. pip install lightgbm.") from exc
    def predict_proba(self,x:np.ndarray)->np.ndarray:
        if not self.available:raise RuntimeError("LightGBM chưa fit.")
        return self.model.predict_proba(x)

class ProbabilityCalibrator:
    def __init__(self):self.temperature=1.0;self.brier_score=None
    def fit(self,p:np.ndarray,y:np.ndarray)->None:
        self.brier_score=float(np.mean((p[np.arange(len(y)),y]-1)**2));best=(1.0,float("inf"))
        for temp in np.logspace(-1,1,81):
            z=np.log(np.clip(p,1e-8,1))/temp;q=np.exp(z-z.max(1,keepdims=True));q/=q.sum(1,keepdims=True);loss=-np.mean(np.log(np.clip(q[np.arange(len(y)),y],1e-8,1)))
            if loss<best[1]:best=(float(temp),loss)
        self.temperature=best[0]
    def calibrate(self,p:np.ndarray)->np.ndarray:
        z=np.log(np.clip(p,1e-8,1))/self.temperature;q=np.exp(z-z.max(1,keepdims=True));q/=q.sum(1,keepdims=True);return q

class DriverExplainer:
    def explain_top3(self,names:list[str],values:np.ndarray,contribution:np.ndarray|None=None)->list[dict[str,Any]]:
        c=np.abs(values) if contribution is None else contribution;idx=np.argsort(c)[-3:][::-1]
        return [{"feature_name":names[int(i)],"contribution":float(c[int(i)]),"direction":"positive" if values[int(i)]>=0 else "negative","explanation_vi":"Đóng góp deterministic/permutation fallback."} for i in idx]
    def shap_top3(self,model:Any,names:list[str],values:np.ndarray)->list[dict[str,Any]]|None:
        try:
            import shap
            a=np.asarray(shap.TreeExplainer(model).shap_values(values.reshape(1,-1)))
            if a.ndim==3:a=a[0,:,np.argmax(np.abs(a).mean((0,1)))]
            elif a.ndim==2:a=a[0]
            return self.explain_top3(names,values,np.abs(a))
        except Exception as exc:LOGGER.warning("SHAP fallback: %s",exc);return None

class XauusdHybridModel:
    def __init__(self,input_size:int=45,sequence_length:int=64):
        self.sequence_encoder=SequenceEncoder(input_size,sequence_length);self.context_model=LightGBMContextModel();self.calibrator=ProbabilityCalibrator();self.explainer=DriverExplainer();self.fitted=False
    def fit(self,sequences:np.ndarray,table:np.ndarray,labels:np.ndarray)->None:
        self.sequence_encoder.fit(sequences,labels);seq=np.array([self.sequence_encoder.predict_proba(s) for s in sequences]);ctx=np.concatenate([table,seq],1);self.context_model.fit(ctx,labels);p=self.context_model.predict_proba(ctx);self.calibrator.fit(p,labels);self.fitted=True
    def predict_proba(self,sequence:np.ndarray,table:np.ndarray)->np.ndarray:
        seq=self.sequence_encoder.predict_proba(sequence);ctx=np.concatenate([table,seq]);p=self.context_model.predict_proba(ctx.reshape(1,-1))[0] if self.context_model.available else seq;return self.calibrator.calibrate(p.reshape(1,-1))[0]
    def predict(self,sequence:np.ndarray,table:np.ndarray)->dict[str,Any]:
        p=self.predict_proba(sequence,table);return{"label":["BUY","SELL","HOLD"][int(np.argmax(p))],"probabilities":p.tolist()}
    def calibrate(self,p:np.ndarray,y:np.ndarray)->None:self.calibrator.fit(p,y)
    def explain_top3(self,names:list[str],values:np.ndarray)->list[dict[str,Any]]:
        return self.explainer.shap_top3(getattr(self.context_model,"model",None),names,values) or self.explainer.explain_top3(names,values)
    def save(self,path:str)->None:
        state_dict={k:v.detach().cpu().numpy().tolist() for k,v in self.sequence_encoder.net.state_dict().items()} if self.sequence_encoder.available else {}
        context_blob=""
        if self.context_model.available:
            import base64
            context_blob=base64.b64encode(self.context_model.model.booster_.model_to_string().encode()).decode()
        d={"input_size":self.sequence_encoder.input_size,"sequence_length":self.sequence_encoder.sequence_length,"fitted":self.fitted,"mean":getattr(self.sequence_encoder,"mean",np.array([])).tolist(),"std":getattr(self.sequence_encoder,"std",np.array([])).tolist(),"class_prior":getattr(self.sequence_encoder,"class_prior",np.array([])).tolist(),"temperature":self.calibrator.temperature,"brier_score":self.calibrator.brier_score,"sequence_state_dict":state_dict,"context_model_blob":context_blob,"metadata":{"framework":"pytorch+lightgbm","schema_version":"1.0.0","trained_weights":self.fitted}}
        Path(path).write_text(json.dumps(d),encoding="utf-8")
    @classmethod
    def load(cls,path:str)->"XauusdHybridModel":
        d=json.loads(Path(path).read_text());m=cls(d["input_size"],d["sequence_length"]);m.sequence_encoder.mean=np.array(d["mean"]);m.sequence_encoder.std=np.array(d["std"]);m.sequence_encoder.class_prior=np.array(d["class_prior"]);m.calibrator.temperature=d["temperature"];m.calibrator.brier_score=d["brier_score"];m.fitted=d["fitted"]
        if d.get("sequence_state_dict") and m.sequence_encoder.available:
            m.sequence_encoder.net.load_state_dict({k:m.sequence_encoder.torch.tensor(v) for k,v in d["sequence_state_dict"].items()})
        if d.get("context_model_blob"):
            import base64,lightgbm
            text=base64.b64decode(d["context_model_blob"]).decode()
            m.context_model.model=lightgbm.Booster(model_str=text);m.context_model.available=True
        return m
    def to_dict(self)->dict[str,Any]:return{"fitted":self.fitted,"sequence_length":self.sequence_encoder.sequence_length,"input_size":self.sequence_encoder.input_size}

def quality_gate(has_real_candles:bool,staleness_sec:float,sequence_length:int,invalid_ratio:float=0.0,max_staleness_sec:float=120.0,max_invalid_ratio:float=.10)->dict[str,Any]:
    reasons=[]
    if not has_real_candles:reasons.append("has_real_candles=false")
    if staleness_sec>max_staleness_sec:reasons.append("staleness_exceeded")
    if sequence_length<64:reasons.append("insufficient_history")
    if invalid_ratio>max_invalid_ratio:reasons.append("invalid_candle_ratio")
    return{"allowed":not reasons,"label":"HOLD" if reasons else None,"status":"insufficient_horizon" if sequence_length<64 else "quality_gate_failed" if reasons else "ok","reasons":reasons}
