#!/usr/bin/env python3
"""Downloads the third-party files that read the photo of a label into app/ocr/vendor. Needs Python 3 only.

  vendor.py          downloads the files that are missing or different

Versions are pinned, and each file must have the fingerprint written in app/js/photo.js: anything else is refused.
"""
import hashlib
import io
import re
import sys
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / 'app' / 'ocr' / 'vendor'
ENGINE = 'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz'
MODELS = 'https://media.githubusercontent.com/media/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr-models/60c7c79a407c434c4dee94221703fd3278471f57'
TEXTS = MODELS.replace('media.githubusercontent.com/media', 'raw.githubusercontent.com')  # small files are stored apart
# Published name -> address, and path inside the archive if it is one.
SOURCES = {
    'ort.js': (ENGINE, 'package/dist/ort.wasm.bundle.min.mjs'),
    'ort.wasm': (ENGINE, 'package/dist/ort-wasm-simd-threaded.wasm'),
    'detection.ort': (f'{MODELS}/detection/ort/PP-OCRv6_small_det.ort', None),
    'recognition.onnx': (f'{MODELS}/recognition/multi/latin/v5/latin_PP-OCRv5_mobile_rec_infer.onnx', None),
    'characters.txt': (f'{TEXTS}/recognition/multi/latin/v5/ppocrv5_latin_dict.txt', None),
}


def fingerprint(data):
    return hashlib.sha256(data).hexdigest()


def download(address, cache={}):
    if address not in cache:
        print(f'Downloading {address}')
        with urllib.request.urlopen(address, timeout=120) as response:
            cache[address] = response.read()
    return cache[address]


def main():
    source = (ROOT / 'app' / 'js' / 'photo.js').read_text(encoding='utf-8')
    expected = dict(re.findall(r"\['([\w.]+)', '([0-9a-f]{64})'\]", source))
    if expected.keys() != SOURCES.keys():
        sys.exit('The files listed here and in app/js/photo.js are not the same.')
    for name, (address, member) in SOURCES.items():
        path = FOLDER / name
        if path.exists() and fingerprint(path.read_bytes()) == expected[name]:
            continue
        data = download(address)
        if member:
            with tarfile.open(fileobj=io.BytesIO(data)) as archive:
                data = archive.extractfile(member).read()  # read in memory: the archive never writes a file itself
        if fingerprint(data) != expected[name]:
            sys.exit(f'{name} is not the expected file: nothing was written for it.')
        path.write_bytes(data)
    print('The third-party files are the expected ones.')


if __name__ == '__main__':
    main()
