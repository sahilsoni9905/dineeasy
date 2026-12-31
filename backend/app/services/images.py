"""Photo storage on this computer. Only this file changes when we move to cloud storage."""

import io
import secrets
import shutil
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

URL_PREFIX = "/api/uploads"
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 40_000_000
MAX_SIDE = {"logo": 512, "cover": 1600, "gallery": 1200, "dish": 800, "chat": 1600, "menu": 2400}


class BadImage(ValueError):
    pass


def save_image(root: Path, folder: str, kind: str, data: bytes) -> str:
    """Re-encode the picture and return its address.

    Re-encoding shrinks large phone photos, drops hidden data such as GPS position,
    and makes sure nothing but a real picture is ever stored.
    """
    if len(data) > MAX_BYTES:
        raise BadImage("The photo is too large. The limit is 10 MB.")
    try:
        image = Image.open(io.BytesIO(data))
        if image.format not in {"JPEG", "PNG", "WEBP"}:
            raise BadImage("Use a JPG, PNG or WebP photo")
        if image.width * image.height > MAX_PIXELS:
            raise BadImage("The photo has too many pixels")
        image = ImageOps.exif_transpose(image)
        image = image.convert("RGBA" if image.has_transparency_data else "RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise BadImage("This file is not a photo we can read")
    image.thumbnail((MAX_SIDE[kind], MAX_SIDE[kind]))
    name = f"{secrets.token_hex(16)}.webp"
    (root / folder).mkdir(parents=True, exist_ok=True)
    image.save(root / folder / name, "WEBP", quality=82)
    return f"{URL_PREFIX}/{folder}/{name}"


def delete_image(root: Path, url: str | None) -> None:
    if url and url.startswith(URL_PREFIX + "/"):
        path = (root / url.removeprefix(URL_PREFIX + "/")).resolve()
        if path.is_relative_to(root.resolve()):
            path.unlink(missing_ok=True)


def delete_folder(root: Path, folder: str) -> None:
    shutil.rmtree(root / folder, ignore_errors=True)
