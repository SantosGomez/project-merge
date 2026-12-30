# -*- coding: utf-8 -*-
"""Lectura y validación local de la e.firma (.cer / .key). No envía nada a internet."""
from datetime import datetime, timezone

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.x509.oid import NameOID

OID_UNICO = x509.ObjectIdentifier("2.5.4.45")      # x500UniqueIdentifier: "RFC / RFC representante"


class ErrorEfirma(Exception):
    pass


def _tlv(data: bytes, pos: int):
    """Un elemento DER de longitud definida: (etiqueta, contenido, posición del siguiente)."""
    etiqueta, largo, ini = data[pos], data[pos + 1], pos + 2
    if largo & 0x80:
        n = largo & 0x7F
        if not 1 <= n <= 4:
            raise ValueError("longitud DER no admitida")
        largo, ini = int.from_bytes(data[ini:ini + n], "big"), ini + n
    fin = ini + largo
    if fin > len(data):
        raise ValueError("DER incompleto")
    return etiqueta, data[ini:fin], fin


def _der(etiqueta: int, contenido: bytes) -> bytes:
    n = len(contenido)
    if n < 0x80:
        return bytes([etiqueta, n]) + contenido
    largo = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([etiqueta, 0x80 | len(largo)]) + largo + contenido


def _elementos(contenido: bytes) -> list:
    partes, pos = [], 0
    while pos < len(contenido):
        etiqueta, valor, pos = _tlv(contenido, pos)
        partes.append((etiqueta, valor))
    return partes


_TEXTOS = (0x0C, 0x13, 0x14, 0x16)      # UTF8String, PrintableString, T61String, IA5String


def _nombre_en_utf8(etiqueta: int, contenido: bytes) -> bytes:
    """Reescribe en UTF8String los textos de un nombre X.500."""
    if etiqueta in (0x30, 0x31):        # SEQUENCE y SET
        return _der(etiqueta, b"".join(_nombre_en_utf8(e, c) for e, c in _elementos(contenido)))
    if etiqueta not in _TEXTOS:
        return _der(etiqueta, contenido)
    try:
        texto = contenido.decode("utf-8")
    except UnicodeDecodeError:
        texto = contenido.decode("latin-1")
    return _der(0x0C, texto.encode("utf-8"))


def _normalizar(data: bytes) -> bytes:
    """Copia en memoria del certificado con el emisor y el titular en UTF-8 y sin bytes sobrantes.

    El SAT emite nombres que `cryptography` rechaza (p. ej. la «Ñ» en T61String latin-1). La copia solo sirve
    para leer los datos y la llave pública: su firma ya no es válida y nunca se guarda ni se envía.
    """
    etiqueta, cuerpo, _ = _tlv(data, 0)
    (e_tbs, tbs), *firma = _elementos(cuerpo)
    campos = _elementos(tbs)
    emisor = 3 if campos[0][0] == 0xA0 else 2       # la versión (etiqueta 0xA0) es opcional
    for i in (emisor, emisor + 2):                  # emisor, vigencia, titular
        campos[i] = _tlv(_nombre_en_utf8(*campos[i]), 0)[:2]
    nuevo = _der(e_tbs, b"".join(_der(e, c) for e, c in campos))
    return _der(etiqueta, nuevo + b"".join(_der(e, c) for e, c in firma))


def _cargar_cert(data: bytes):
    motivo = None
    for cargar in (
        x509.load_der_x509_certificate,
        x509.load_pem_x509_certificate,
        lambda d: x509.load_der_x509_certificate(_normalizar(d)),
    ):
        try:
            cert = cargar(data)
            cert.subject        # el nombre se interpreta al leerlo: aquí falla el que no cumple el estándar
            return cert
        except Exception as e:
            motivo = motivo or e
    raise ErrorEfirma("El archivo .cer no es un certificado válido.") from motivo


def _attr(nombre, oid) -> str:
    try:
        vals = nombre.get_attributes_for_oid(oid)
    except Exception:
        return ""
    if not vals:
        return ""
    v = vals[0].value
    if isinstance(v, bytes):
        v = v.decode("latin-1", "ignore")
    return str(v).strip()


def _vigencia(cert):
    ini = getattr(cert, "not_valid_before_utc", None) or cert.not_valid_before.replace(tzinfo=timezone.utc)
    fin = getattr(cert, "not_valid_after_utc", None) or cert.not_valid_after.replace(tzinfo=timezone.utc)
    return ini, fin


def leer_certificado(data: bytes) -> dict:
    cert = _cargar_cert(data)
    subj = cert.subject
    unico = _attr(subj, OID_UNICO)
    partes = [p.strip().upper() for p in unico.split("/")] if unico else []
    rfc = partes[0] if partes else ""
    rfc_rep = partes[1] if len(partes) > 1 and partes[1] else ""
    nombre = _attr(subj, NameOID.COMMON_NAME) or _attr(subj, NameOID.ORGANIZATION_NAME)
    unidad = _attr(subj, NameOID.ORGANIZATIONAL_UNIT_NAME)

    # Número de certificado SAT (el número de serie viene codificado en ASCII)
    try:
        hx = format(cert.serial_number, "x")
        hx = hx if len(hx) % 2 == 0 else "0" + hx
        no_cert = bytes.fromhex(hx).decode("ascii")
        if not no_cert.isdigit():
            no_cert = hx
    except Exception:
        no_cert = str(cert.serial_number)

    # e.firma (FIEL) vs Certificado de Sello Digital (CSD)
    es_fiel = True
    try:
        ku = cert.extensions.get_extension_for_class(x509.KeyUsage).value
        es_fiel = bool(ku.key_agreement or ku.data_encipherment)
    except Exception:
        pass
    if unidad:            # los CSD llevan la sucursal/unidad en OU
        es_fiel = False

    ini, fin = _vigencia(cert)
    ahora = datetime.now(timezone.utc)
    return {
        "rfc": rfc,
        "rfc_representante": rfc_rep,
        "nombre": nombre,
        "no_certificado": no_cert,
        "vigencia_inicio": ini,
        "vigencia_fin": fin,
        "vigente": ini <= ahora <= fin,
        "dias_para_vencer": (fin - ahora).days,
        "es_fiel": es_fiel,
        "_cert": cert,
    }


def validar_llave(key_data: bytes, contrasena: str, info_cert: dict) -> None:
    """Descifra el .key con la contraseña y verifica que corresponda al .cer."""
    llave = None
    ultimo = None
    for codif in ("utf-8", "latin-1"):
        pwd = contrasena.encode(codif, "ignore")
        for cargar in (serialization.load_der_private_key, serialization.load_pem_private_key):
            try:
                llave = cargar(key_data, password=pwd)
                break
            except Exception as e:      # contraseña incorrecta o formato distinto
                ultimo = e
        if llave is not None:
            break
    if llave is None:
        raise ErrorEfirma("No se pudo abrir la clave privada (.key): la contraseña es incorrecta "
                          "o el archivo no es la clave privada de la e.firma.") from ultimo
    pub_cert = info_cert["_cert"].public_key().public_numbers()
    if llave.public_key().public_numbers() != pub_cert:
        raise ErrorEfirma("La clave privada (.key) no corresponde al certificado (.cer).")


def resumen_texto(info: dict) -> str:
    fin = info["vigencia_fin"].astimezone()
    return (f"RFC: {info['rfc']}\n"
            f"Nombre: {info['nombre']}\n"
            f"No. de certificado: {info['no_certificado']}\n"
            f"Vigente hasta: {fin:%d/%m/%Y} ({info['dias_para_vencer']} días)\n"
            f"Tipo: {'e.firma' if info['es_fiel'] else 'CSD (sello digital) — NO sirve para el portal'}")
