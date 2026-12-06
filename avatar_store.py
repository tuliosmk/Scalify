"""Private Supabase Storage access for Scalify-managed accounts."""
import base64
import io
import os
import re
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


MAX_AVATAR_BYTES = 512_000
MAX_INPUT_BYTES = 2_000_000


class AvatarStorageError(RuntimeError):
    pass


def credentials():
    url = os.getenv('SCALIFY_STORAGE_URL', '').rstrip('/')
    key = os.getenv('SCALIFY_STORAGE_KEY', '')
    parsed = urlsplit(url)
    if key and parsed.scheme == 'https' and re.fullmatch(r'[a-z0-9]+\.supabase\.co', parsed.netloc) and not (
        parsed.path or parsed.query or parsed.fragment
    ):
        return url, key
    return '', ''


def storage_request(method, path, data=None):
    url, key = credentials()
    if not key:
        raise AvatarStorageError('O armazenamento de fotos ainda não está configurado.')
    headers = {'Authorization': f'Bearer {key}', 'apikey': key}
    if data is not None:
        headers['Content-Type'] = 'image/jpeg'
    request = Request(url + '/storage/v1/object/' + path, data=data, headers=headers, method=method)
    try:
        with urlopen(request, timeout=6) as response:
            return response.read(MAX_AVATAR_BYTES)
    except (URLError, TimeoutError):
        raise AvatarStorageError('Não foi possível acessar o armazenamento de fotos.') from None


def object_path(name):
    if not re.fullmatch(r'[a-f0-9]+/[a-f0-9]+\.jpg', name):
        raise AvatarStorageError('Foto indisponível.')
    return 'scalify-avatars/' + name


def prepare_image(encoded):
    from PIL import Image, ImageOps, UnidentifiedImageError

    if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_INPUT_BYTES + 2) // 3):
        raise ValueError('Selecione uma imagem de até 2 MB.')
    try:
        content = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise ValueError('Use uma imagem JPG, PNG ou WebP válida.') from None
    if len(content) > MAX_INPUT_BYTES:
        raise ValueError('Selecione uma imagem de até 2 MB.')
    try:
        with Image.open(io.BytesIO(content), formats=['JPEG', 'PNG', 'WEBP']) as source:
            if source.width * source.height > 20_000_000:
                raise ValueError
            image = ImageOps.fit(ImageOps.exif_transpose(source).convert('RGB'), (256, 256))
        for quality in (85, 75, 65, 50):
            output = io.BytesIO()
            image.save(output, format='JPEG', quality=quality, optimize=True)
            if output.tell() <= MAX_AVATAR_BYTES:
                return output.getvalue()
    except (ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError):
        raise ValueError('Use uma imagem JPG, PNG ou WebP válida, de até 20 megapixels.') from None
    raise ValueError('Não foi possível reduzir a foto para 512 KB.')
