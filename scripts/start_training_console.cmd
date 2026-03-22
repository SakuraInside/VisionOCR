@echo off
setlocal
cd /d %~dp0\..

set TRAIN_DATA=training\lmdb
set CHAR_FILE=training\dtrb_data\characters.txt
set WORK_DIR=training\deep-text-recognition-benchmark

if not exist "%WORK_DIR%" (
  echo DTRB repo not found. Run: powershell -ExecutionPolicy Bypass -File scripts\train_easyocr_custom.ps1
  pause
  exit /b 1
)

cd /d "%WORK_DIR%"

python -u train.py ^
  --train_data "..\lmdb" ^
  --valid_data "..\lmdb" ^
  --select_data train ^
  --batch_ratio 1 ^
  --Transformation TPS ^
  --FeatureExtraction ResNet ^
  --SequenceModeling BiLSTM ^
  --Prediction CTC ^
  --character_file "..\dtrb_data\characters.txt" ^
  --batch_size 64 ^
  --workers 0 ^
  --num_iter 200000 ^
  --valInterval 100 ^
  --imgH 32 ^
  --imgW 100 ^
  --PAD

pause
