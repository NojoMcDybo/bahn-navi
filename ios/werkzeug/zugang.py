"""Prüft vor dem Upload die drei App-Store-Connect-Werte. Nennt nur, was nicht passt, nie die Werte selbst."""
import base64, json, os, re, sys, time, urllib.error, urllib.request
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils

kid, iss, p8 = (os.environ.get(n, "") for n in ("ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_KEY_P8"))
fehler = [f"{n} fehlt" for n in ("ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_KEY_P8", "TEAM") if not os.environ.get(n)]
if kid and not re.fullmatch(r"[A-Z0-9]{10}", kid):
    fehler.append(f"ASC_KEY_ID hat nicht die Form einer Schlüssel-ID (10 Großbuchstaben/Ziffern, hier {len(kid)} Zeichen)")
if iss and not re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", iss):
    fehler.append(f"ASC_ISSUER_ID hat nicht die Form einer Issuer-ID (36 Zeichen mit Bindestrichen, hier {len(iss)} Zeichen)")
key = None
if p8:
    try:
        key = serialization.load_pem_private_key(p8.encode(), None)
    except Exception:
        fehler.append(f"ASC_KEY_P8 ist kein vollständiger Schlüssel (hier {len(p8.splitlines())} Zeilen, BEGIN-Zeile {'da' if 'BEGIN PRIVATE KEY' in p8 else 'fehlt'}, END-Zeile {'da' if 'END PRIVATE KEY' in p8 else 'fehlt'})")
if fehler:
    sys.exit("\n".join("::error::" + f for f in fehler))

b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
teil = ".".join(b64(json.dumps(x).encode()) for x in ({"alg": "ES256", "kid": kid, "typ": "JWT"}, {"iss": iss, "iat": int(time.time()), "exp": int(time.time()) + 300, "aud": "appstoreconnect-v1"}))
r, s = utils.decode_dss_signature(key.sign(teil.encode(), ec.ECDSA(hashes.SHA256())))
anfrage = urllib.request.Request("https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=de.nojo.bahnnavi&fields[apps]=name",
                                 headers={"Authorization": f"Bearer {teil}.{b64(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"})
try:
    apps = json.load(urllib.request.urlopen(anfrage, timeout=30))["data"]
except urllib.error.HTTPError as e:
    grund = {401: "Form stimmt, aber die drei Werte gehören nicht zusammen oder der Schlüssel ist widerrufen", 403: "Schlüssel gültig, aber ohne nötige Rechte"}
    sys.exit(f"::error::Apple lehnt ab ({e.code}): {grund.get(e.code, 'siehe Apple-Status')}")
if not apps:
    sys.exit("::error::Schlüssel gültig, aber keine App mit de.nojo.bahnnavi sichtbar")
print("Zugang in Ordnung, App gefunden:", apps[0]["attributes"]["name"])
