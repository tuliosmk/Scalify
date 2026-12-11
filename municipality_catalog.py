"""Brazilian municipality reference data from the IBGE Localidades API."""
import json
from pathlib import Path

from church_onboarding import OnboardingError

CATALOG_PATH = Path(__file__).resolve().with_name("municipios-ibge.json")
CATALOG = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
MUNICIPALITIES = {
    uf: {name: code for code, name in cities}
    for uf, cities in CATALOG.items()
}


def canonical_municipality(city, state_code):
    """Reject arbitrary or mismatched place names, return official spelling."""
    city, state_code = city.strip(), state_code.strip().upper()
    if city not in MUNICIPALITIES.get(state_code, {}):
        raise OnboardingError("Selecione um município válido para a UF informada.")
    return city, state_code
