"""Быстрая проверка Paddle/CUDA в текущем venv. Запуск: python diagnose_paddle.py"""
import os
import sys

print("VISIONOCR_GPU=", os.getenv("VISIONOCR_GPU", "(unset)"))
try:
    import paddle

    print("paddle_version=", paddle.__version__)
    c = paddle.device.is_compiled_with_cuda()
    print("compiled_with_cuda=", c)
    n = paddle.device.cuda.device_count() if c else 0
    print("cuda_device_count=", n)
    print("get_device=", paddle.device.get_device())
    if c and n > 0:
        try:
            paddle.device.set_device("gpu:0")
            print("after set_device(gpu:0)=", paddle.device.get_device())
        except Exception as e:
            print("set_device failed:", e)
except Exception as e:
    print("ERROR:", e)
    sys.exit(1)
print("OK")
