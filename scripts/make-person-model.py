#!/usr/bin/env python3
"""MediaPipe Selfie Segmentation (Apache-2.0, npm @mediapipe/selfie_segmentation 0.1.1675465747) -> plain TensorFlow Lite.
Its only custom operation, Convolution2DTransposeBias, becomes the standard TRANSPOSE_CONV + ADD, so no extra native code is needed.
pip install ai-edge-litert flatbuffers numpy;  python3 scripts/make-person-model.py selfie_segmentation.tflite"""
import pathlib, sys, numpy as np, flatbuffers
from ai_edge_litert import schema_py_generated as S
model = S.ModelT.InitFromObj(S.Model.GetRootAsModel(pathlib.Path(sys.argv[1]).read_bytes(), 0))
graph = model.subgraphs[0]
def code(kind, version):
    c = S.OperatorCodeT(); c.builtinCode = kind; c.deprecatedBuiltinCode = kind; c.version = version
    model.operatorCodes.append(c); return len(model.operatorCodes) - 1
def tensor(name, shape, kind, data=None):
    b = S.BufferT(); b.data = None if data is None else np.frombuffer(data, np.uint8); model.buffers.append(b)
    t = S.TensorT(); t.name = name; t.shape = np.array(shape, np.int32); t.type = kind; t.buffer = len(model.buffers) - 1
    graph.tensors.append(t); return len(graph.tensors) - 1
at = next(i for i, o in enumerate(graph.operators) if model.operatorCodes[o.opcodeIndex].customCode)
old = graph.operators[at]; image, weights, bias = old.inputs; out = old.outputs[0]
shape = list(graph.tensors[out].shape)
size = tensor('up/shape', [4], S.TensorType.INT32, np.array(shape, np.int32).tobytes()); raw = tensor('up/raw', shape, S.TensorType.FLOAT32)
up = S.OperatorT(); up.opcodeIndex = code(S.BuiltinOperator.TRANSPOSE_CONV, 1); up.inputs = np.array([size, weights, image], np.int32); up.outputs = np.array([raw], np.int32)
o = S.TransposeConvOptionsT(); o.padding = S.Padding.VALID; o.strideW = o.strideH = 2
up.builtinOptionsType = S.BuiltinOptions.TransposeConvOptions; up.builtinOptions = o
add = S.OperatorT(); add.opcodeIndex = code(S.BuiltinOperator.ADD, 1); add.inputs = np.array([raw, bias], np.int32); add.outputs = np.array([out], np.int32)
add.builtinOptionsType = S.BuiltinOptions.AddOptions; add.builtinOptions = S.AddOptionsT()
graph.operators[at:at + 1] = [up, add]
b = flatbuffers.Builder(1 << 20); b.Finish(model.Pack(b), b'TFL3')
target = pathlib.Path(__file__).resolve().parent.parent / 'modules/retro-export/android/src/main/assets/person.tflite'
target.write_bytes(bytes(b.Output())); print(target, target.stat().st_size)
