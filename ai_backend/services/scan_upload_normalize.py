"""
Normalize uploaded medical imaging to a format OpenAI Vision accepts (PNG/JPEG/WebP/GIF URL).
Supports common raster formats via Pillow, optional DICOM via pydicom (first frame / first slice).
"""
from __future__ import annotations

import io
import uuid
from pathlib import Path
from typing import Optional, Tuple

from PIL import Image

# MIME types OpenAI image_url supports well
VISION_MIMES = ("image/png", "image/jpeg", "image/webp", "image/gif")


def _infer_kind(filename: str, content_type: Optional[str]) -> str:
    fn = (filename or "").lower()
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct in ("application/dicom", "application/octet-stream") and fn.endswith(".dcm"):
        return "dicom"
    if fn.endswith(".dcm"):
        return "dicom"
    if ct in VISION_MIMES:
        if "png" in ct:
            return "png"
        if "jpeg" in ct or "jpg" in ct:
            return "jpeg"
        if "webp" in ct:
            return "webp"
        if "gif" in ct:
            return "gif"
    if fn.endswith((".png",)):
        return "png"
    if fn.endswith((".jpg", ".jpeg", ".jpe")):
        return "jpeg"
    if fn.endswith((".webp",)):
        return "webp"
    if fn.endswith((".gif",)):
        return "gif"
    if fn.endswith((".tif", ".tiff",)):
        return "tiff"
    if fn.endswith((".bmp",)):
        return "bmp"
    if fn.endswith((".heic", ".heif")):
        return "heic"
    if ct == "application/octet-stream" or not ct:
        return "pillow_try"
    return "pillow_try"


def _dicom_to_png_bytes(file_bytes: bytes) -> bytes:
    import numpy as np
    import pydicom

    ds = pydicom.dcmread(io.BytesIO(file_bytes), force=True)
    arr = ds.pixel_array
    if arr.ndim == 4:
        arr = arr[0]
    if arr.ndim == 3 and arr.shape[-1] not in (3, 4):
        arr = arr[0]
    if arr.ndim == 3 and arr.shape[-1] in (3, 4):
        rgb = Image.fromarray(arr.astype("uint8")[:, :, :3], mode="RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="PNG")
        return buf.getvalue()
    arr = arr.astype(float)
    vmin, vmax = float(arr.min()), float(arr.max())
    if vmax > vmin:
        norm = (arr - vmin) / (vmax - vmin) * 255.0
    else:
        norm = np.zeros_like(arr, dtype=float)
    rgb = Image.fromarray(norm.astype("uint8"), mode="L").convert("RGB")
    buf = io.BytesIO()
    rgb.save(buf, format="PNG")
    return buf.getvalue()


def _pil_to_png_bytes(file_bytes: bytes) -> bytes:
    im = Image.open(io.BytesIO(file_bytes))
    if getattr(im, "is_animated", False):
        im.seek(0)
    im = im.convert("RGB")
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


def prepare_scan_for_vision(
    file_bytes: bytes,
    filename: str,
    content_type: Optional[str],
    work_dir: str,
) -> Tuple[str, str]:
    """
    Write a temp file and return (path, mime_type) suitable for data:image/...;base64,...
    """
    Path(work_dir).mkdir(parents=True, exist_ok=True)
    kind = _infer_kind(filename, content_type)

    if kind == "dicom":
        try:
            png_bytes = _dicom_to_png_bytes(file_bytes)
        except Exception as e:
            raise ValueError(f"DICOM could not be read ({e}). Export a slice as PNG/JPEG or install pydicom.") from e
        out = Path(work_dir) / f"{uuid.uuid4().hex}_dicom.png"
        out.write_bytes(png_bytes)
        return str(out), "image/png"

    if kind == "heic":
        raise ValueError(
            "HEIC/HEIF is not converted in this server build. Please export the image as JPEG or PNG and re-upload."
        )

    if kind == "gif":
        png_bytes = _pil_to_png_bytes(file_bytes)
        out = Path(work_dir) / f"{uuid.uuid4().hex}.png"
        out.write_bytes(png_bytes)
        return str(out), "image/png"

    if kind in ("png", "jpeg", "webp"):
        ext = ".png" if kind == "png" else (".jpg" if kind == "jpeg" else ".webp")
        mime = {"png": "image/png", "jpeg": "image/jpeg", "webp": "image/webp"}[kind]
        out = Path(work_dir) / f"{uuid.uuid4().hex}{ext}"
        out.write_bytes(file_bytes)
        return str(out), mime

    if kind in ("tiff", "bmp", "pillow_try"):
        try:
            png_bytes = _pil_to_png_bytes(file_bytes)
        except Exception as e:
            raise ValueError(
                f"Could not decode image ({e}). Supported: PNG, JPEG, WebP, GIF, TIFF, BMP, DICOM (.dcm)."
            ) from e
        out = Path(work_dir) / f"{uuid.uuid4().hex}.png"
        out.write_bytes(png_bytes)
        return str(out), "image/png"

    png_bytes = _pil_to_png_bytes(file_bytes)
    out = Path(work_dir) / f"{uuid.uuid4().hex}.png"
    out.write_bytes(png_bytes)
    return str(out), "image/png"


def scan_upload_allowed_content_types() -> frozenset:
    return frozenset(
        {
            "image/png",
            "image/jpeg",
            "image/jpg",
            "image/webp",
            "image/gif",
            "image/tiff",
            "image/x-tiff",
            "image/bmp",
            "image/x-ms-bmp",
            "application/dicom",
            "application/octet-stream",
        }
    )
