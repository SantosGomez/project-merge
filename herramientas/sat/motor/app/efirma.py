# -*- coding: utf-8 -*-
"""Lectura y validación local de la e.firma (.cer / .key). No envía nada a internet."""
from datetime import datetime, timezone

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.x509.oid import NameOID

OID_UNICO = x509.ObjectIdentifier("2.5.4.45")      # x500UniqueIdentifier: "RFC / RFC representante"


class ErrorEfirma(Exception):
    pass


def _cargar_cert(data: bytes):
    try:
        return x509.load_der_x509_certificate(data)
    except Exception:
        try:
            return x509.load_pem_x509_certificate(data)
        except Exception as e:
            raise ErrorEfirma("El archivo .cer no es un certificado válido.") from e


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
