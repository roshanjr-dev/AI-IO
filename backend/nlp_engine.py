"""
AI-IO — NLP & Regex Entity Extraction Engine
Extracts PERSON, LOCATION, ORGANIZATION (via spaCy NER) and
PHONE, VEHICLE, IMEI (via Indian-format regex) from raw text.
"""
import re

# --- Lazy-load spaCy model ---
_nlp = None

def get_nlp():
    global _nlp
    if _nlp is None:
        try:
            import spacy
            try:
                _nlp = spacy.load("en_core_web_sm")
            except OSError:
                import subprocess, sys
                subprocess.check_call([sys.executable, "-m", "spacy", "download", "en_core_web_sm"])
                _nlp = spacy.load("en_core_web_sm")
        except Exception as e:
            print(f"[Warning] spaCy NLP engine load failed ({e}). Falling back to regex entity extraction.")
            _nlp = False
    return _nlp if _nlp is not False else None


# --- Regex Patterns ---

# Indian mobile: 10 digits starting with 6-9, optionally prefixed by +91 or 0
PHONE_PATTERN = re.compile(
    r'(?:(?:\+91[\s\-]?)|(?:0))?([6-9]\d{9})\b'
)

# Indian vehicle registration: 2 letters + 2 digits + 1-2 letters + 4 digits
VEHICLE_PATTERN = re.compile(
    r'\b([A-Z]{2}\d{2}[A-Z]{1,2}\d{4})\b'
)

# IMEI: exactly 15 digits (not part of a longer number)
IMEI_PATTERN = re.compile(
    r'(?<!\d)(\d{15})(?!\d)'
)

# Account numbers: ACC_ followed by digits
ACCOUNT_PATTERN = re.compile(
    r'\b(ACC_\d+)\b'
)

# Case / FIR numbers
CASE_PATTERN = re.compile(
    r'(FIR/\d{4}/[A-Z]{2,}/\d+|\bFIR-\d{4}-\d+\b)'
)

# Fallback Person Name regex: Capitalized Full Names (e.g. Rohan Verma, Karan Malhotra)
NAME_PATTERN = re.compile(
    r'\b([A-Z][a-z]{2,}\s+[A-Z][a-z]{2,})\b'
)


def extract_entities_from_text(text):
    """
    Run full extraction pipeline on a text string.
    Returns a list of dicts: [{ 'entity_type': ..., 'value': ..., 'confidence': ... }]
    """
    results = []
    seen = set()  # de-duplicate within a single text block
    
    # --- spaCy NER (if available) ---
    nlp = get_nlp()
    if nlp is not None:
        try:
            doc = nlp(text)
            for ent in doc.ents:
                value = ent.text.strip()
                if len(value) < 2:
                    continue
                
                if ent.label_ == 'PERSON':
                    entity_type = 'PERSON'
                elif ent.label_ in ('GPE', 'LOC', 'FAC', 'ORG'):
                    entity_type = 'LOCATION'
                else:
                    continue
                
                key = (entity_type, value.upper())
                if key not in seen:
                    seen.add(key)
                    results.append({
                        'entity_type': entity_type,
                        'value': value,
                        'confidence': round(0.7 + (0.3 * (len(value) > 3)), 2)
                    })
        except Exception as e:
            print(f"[Warning] spaCy execution error ({e}); using regex fallback.")

    # --- Regex Fallback for Person Names ---
    for match in NAME_PATTERN.finditer(text):
        name = match.group(1).strip()
        # Avoid matching keywords like 'Bank Account' or 'Call Record'
        if any(w in name.lower() for w in ['bank', 'account', 'case', 'incident', 'report', 'police', 'station']):
            continue
        key = ('PERSON', name.upper())
        if key not in seen:
            seen.add(key)
            results.append({
                'entity_type': 'PERSON',
                'value': name,
                'confidence': 0.85
            })
    
    # --- Regex: Phone Numbers ---
    for match in PHONE_PATTERN.finditer(text):
        phone = match.group(1)
        key = ('PHONE', phone)
        if key not in seen:
            seen.add(key)
            results.append({
                'entity_type': 'PHONE',
                'value': phone,
                'confidence': 0.95
            })
    
    # --- Regex: Vehicle Plates ---
    for match in VEHICLE_PATTERN.finditer(text):
        plate = match.group(1)
        key = ('VEHICLE', plate)
        if key not in seen:
            seen.add(key)
            results.append({
                'entity_type': 'VEHICLE',
                'value': plate,
                'confidence': 0.95
            })
    
    # --- Regex: IMEI Numbers ---
    for match in IMEI_PATTERN.finditer(text):
        imei = match.group(1)
        key = ('IMEI', imei)
        if key not in seen:
            seen.add(key)
            results.append({
                'entity_type': 'PHONE',
                'value': f'IMEI:{imei}',
                'confidence': 0.90
            })
    
    # --- Regex: Account Numbers ---
    for match in ACCOUNT_PATTERN.finditer(text):
        acc = match.group(1)
        key = ('ACCOUNT', acc)
        if key not in seen:
            seen.add(key)
            results.append({
                'entity_type': 'ACCOUNT',
                'value': acc,
                'confidence': 0.95
            })
    
    # --- Regex: Case Numbers ---
    for match in CASE_PATTERN.finditer(text):
        case = match.group(1)
        key = ('CASE', case)
        if key not in seen:
            seen.add(key)
            results.append({
                'entity_type': 'CASE',
                'value': case,
                'confidence': 1.0
            })
    
    return results



def extract_entities_from_cdr_row(row_dict):
    """
    Extract entities from a single CDR CSV row.
    Expected columns: caller, receiver, caller_imei, receiver_imei
    """
    results = []
    
    for field in ['caller', 'receiver']:
        val = str(row_dict.get(field, '')).strip()
        if PHONE_PATTERN.match(val):
            results.append({'entity_type': 'PHONE', 'value': val, 'confidence': 0.99})
    
    for field in ['caller_imei', 'receiver_imei']:
        val = str(row_dict.get(field, '')).strip()
        if val and len(val) == 15 and val.isdigit():
            results.append({'entity_type': 'PHONE', 'value': f'IMEI:{val}', 'confidence': 0.95})
    
    return results


def extract_entities_from_transaction_row(row_dict):
    """
    Extract entities from a single bank transaction CSV row.
    Expected columns: from_account, to_account, amount
    """
    results = []
    
    for field in ['from_account', 'to_account']:
        val = str(row_dict.get(field, '')).strip()
        if val.startswith('ACC_'):
            results.append({'entity_type': 'ACCOUNT', 'value': val, 'confidence': 0.99})
    
    return results
