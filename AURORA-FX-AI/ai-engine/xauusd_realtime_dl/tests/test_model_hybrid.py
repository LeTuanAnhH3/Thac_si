from xauusd_realtime_dl.model_hybrid import quality_gate

def test_quality_gate_holds():
    assert quality_gate(False, 0, 64)["label"] == "HOLD"
    assert quality_gate(True, 200, 64)["label"] == "HOLD"
    assert quality_gate(True, 0, 63)["status"] == "insufficient_horizon"

def test_calibration_and_shap_fallback():
    from xauusd_realtime_dl.model_hybrid import ProbabilityCalibrator,DriverExplainer
    import numpy as np
    c=ProbabilityCalibrator();p=np.array([[.7,.2,.1],[.2,.7,.1]]);c.fit(p,np.array([0,1]))
    assert c.calibrate(p).shape==(2,3)
    d=DriverExplainer().explain_top3(["a","b","c"],np.array([1.,-2.,.5]))
    assert len(d)==3 and d[0]["feature_name"]=="b"

def test_save_load_state_dict(tmp_path):
    import numpy as np
    from xauusd_realtime_dl.model_hybrid import XauusdHybridModel
    x=np.random.default_rng(1).normal(size=(12,64,45)).astype(float)
    table=np.random.default_rng(2).normal(size=(12,45)).astype(float)
    y=np.array([0,1,2]*4)
    m=XauusdHybridModel(input_size=45);m.fit(x,table,y)
    path=tmp_path/"hybrid.json";m.save(str(path));n=XauusdHybridModel.load(str(path))
    assert n.fitted and n.sequence_encoder.available
    assert n.sequence_encoder.net.state_dict()
    assert n.context_model.available
