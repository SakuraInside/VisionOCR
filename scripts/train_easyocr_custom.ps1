param(
  [string]$DtrbDir = "training\\deep-text-recognition-benchmark",
  [string]$DatasetRoot = "datasets\\comnist",
  [string]$PrepDir = "training\\dtrb_data",
  [string]$LmdbRoot = "training\\lmdb",
  [int]$BatchSize = 64,
  [int]$NumIter = 200000,
  [int]$ValInterval = 100
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $PrepDir)) {
  python scripts\\prepare_comnist_dtrb.py --dataset $DatasetRoot --out $PrepDir
}

if (-not (Test-Path $DtrbDir)) {
  git clone https://github.com/clovaai/deep-text-recognition-benchmark.git $DtrbDir
}

# Resolve paths before changing directory
$datasetAbs = (Resolve-Path $DatasetRoot).Path
$prepAbs = (Resolve-Path $PrepDir).Path
$lmdbAbs = (Resolve-Path $LmdbRoot -ErrorAction SilentlyContinue)

Push-Location $DtrbDir
try {
  # Minimal deps (DTRB repo doesn't include requirements.txt)
  pip install fire lmdb natsort nltk pillow opencv-python
  pip install torch torchvision

  if (-not $lmdbAbs) {
    New-Item -ItemType Directory -Path $LmdbRoot | Out-Null
    $lmdbAbs = (Resolve-Path $LmdbRoot).Path
  } else {
    $lmdbAbs = $lmdbAbs.Path
  }

  $trainOut = Join-Path $lmdbAbs "train"
  $validOut = Join-Path $lmdbAbs "valid"

  $trainMdb = Join-Path $trainOut "data.mdb"
  $validMdb = Join-Path $validOut "data.mdb"

  $needTrain = -not (Test-Path $trainMdb) -or ((Get-Item $trainMdb).Length -lt 1048576)
  $needValid = -not (Test-Path $validMdb) -or ((Get-Item $validMdb).Length -lt 1048576)

  if ($needTrain) {
    if (Test-Path $trainOut) { Remove-Item -Recurse -Force $trainOut }
    python create_lmdb_dataset.py --inputPath $datasetAbs --gtFile (Join-Path $prepAbs "gt_train.txt") --outputPath $trainOut
  }
  if ($needValid) {
    if (Test-Path $validOut) { Remove-Item -Recurse -Force $validOut }
    python create_lmdb_dataset.py --inputPath $datasetAbs --gtFile (Join-Path $prepAbs "gt_valid.txt") --outputPath $validOut
  }

  $charsFile = Join-Path $prepAbs "characters.txt"

  python train.py `
    --train_data $lmdbAbs `
    --valid_data $lmdbAbs `
    --select_data train `
    --batch_ratio 1 `
    --Transformation TPS `
    --FeatureExtraction ResNet `
    --SequenceModeling BiLSTM `
    --Prediction CTC `
    --character_file $charsFile `
    --batch_size $BatchSize `
    --workers 0 `
    --num_iter $NumIter `
    --valInterval $ValInterval `
    --imgH 32 `
    --imgW 100 `
    --PAD
} finally {
  Pop-Location
}
