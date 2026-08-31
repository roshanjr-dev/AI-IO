"""
AI-IO — Database Seed Script
Creates schema, ingests sample agencies, cases, and data files,
extracts entities, builds relationships, and evaluates alias matches.
Run: python seed_db.py
"""
import os
import sys
import csv
from datetime import datetime

# Ensure we can import from the backend directory
sys.path.insert(0, os.path.dirname(__file__))

from app import create_app, db
from models import Agency, Case, SourceRecord, Entity, Relationship, AliasMatch
from nlp_engine import extract_entities_from_text, extract_entities_from_cdr_row, extract_entities_from_transaction_row
from rapidfuzz import fuzz

DATA_DIR = os.path.join(os.path.dirname(__file__), '..', 'data', 'sample')


def seed():
    app = create_app()
    with app.app_context():
        print("🗑️  Dropping existing tables...")
        db.drop_all()
        print("📋 Creating tables...")
        db.create_all()

        print("\n🏢 Seeding agencies...")
        a1 = Agency(name="Mumbai Police - Andheri Station", jurisdiction="Mumbai West")
        a2 = Agency(name="Delhi Police - Connaught Place Station", jurisdiction="New Delhi Central")
        a3 = Agency(name="Bengaluru Police - Koramangala Station", jurisdiction="Bengaluru Urban")
        db.session.add_all([a1, a2, a3])
        db.session.flush()

        print("\n📁 Seeding FIR cases...")
        c1 = Case(fir_number="FIR-2024-001", agency_id=a1.id, station=a1.name, district="Mumbai", state="Maharashtra", status="OPEN", opened_date=datetime.strptime("2024-01-15", "%Y-%m-%d").date())
        c2 = Case(fir_number="FIR-2024-002", agency_id=a2.id, station=a2.name, district="New Delhi", state="Delhi", status="OPEN", opened_date=datetime.strptime("2024-02-10", "%Y-%m-%d").date())
        c3 = Case(fir_number="FIR-2024-003", agency_id=a3.id, station=a3.name, district="Bengaluru", state="Karnataka", status="OPEN", opened_date=datetime.strptime("2024-03-05", "%Y-%m-%d").date())
        db.session.add_all([c1, c2, c3])
        db.session.flush()
        
        fir_mapping = {
            'fir_case_001.txt': (a1, c1, 'Insp. R. Sharma', 'OFF-REC-2024-001'),
            'fir_case_002.txt': (a2, c2, 'Sub-Insp. V. Kumar', 'OFF-REC-2024-002'),
            'fir_case_003.txt': (a3, c3, 'Det. A. Patil', 'OFF-REC-2024-003'),
        }

        print("\n📄 Processing FIR text files...")
        for fname, (agency, case, officer, rec_num) in fir_mapping.items():
            fpath = os.path.join(DATA_DIR, fname)
            if os.path.exists(fpath):
                _process_fir(fpath, fname, agency, case, officer, rec_num)
                print(f"   ✅ {fname} -> {case.fir_number} ({agency.name})")
            else:
                print(f"   ❌ {fname} not found")
        
        print("\n📞 Processing CDR records...")
        cdr_path = os.path.join(DATA_DIR, 'cdr_records.csv')
        if os.path.exists(cdr_path):
            _process_csv(cdr_path, 'cdr_records.csv', 'CDR', a1, c1, 'Insp. R. Sharma', 'OFF-REC-CDR-001')
            print(f"   ✅ cdr_records.csv -> {c1.fir_number}")
        
        print("\n💰 Processing bank transactions...")
        txn_path = os.path.join(DATA_DIR, 'bank_transactions.csv')
        if os.path.exists(txn_path):
            _process_csv(txn_path, 'bank_transactions.csv', 'TRANSACTION', a2, c2, 'Sub-Insp. V. Kumar', 'OFF-REC-TXN-001')
            print(f"   ✅ bank_transactions.csv -> {c2.fir_number}")
        
        db.session.commit()
        
        # --- Link persons to their phones/vehicles/accounts ---
        print("\n🔗 Building cross-entity relationships from FIR context...")
        _build_fir_relationships()
        db.session.commit()
        
        # --- Evaluate aliases ---
        print("\n🔍 Evaluating alias matches...")
        n = _evaluate_aliases()
        print(f"   Found {n} potential alias matches")
        db.session.commit()
        
        # --- Print summary ---
        ag_count = Agency.query.count()
        cs_count = Case.query.count()
        sr_count = SourceRecord.query.count()
        e_count = Entity.query.count()
        r_count = Relationship.query.count()
        a_count = AliasMatch.query.count()
        print(f"\n{'='*50}")
        print(f"✅ SEED COMPLETE")
        print(f"   Agencies       : {ag_count}")
        print(f"   Cases          : {cs_count}")
        print(f"   Source Records : {sr_count}")
        print(f"   Entities       : {e_count}")
        print(f"   Relationships  : {r_count}")
        print(f"   Alias Matches  : {a_count}")
        print(f"{'='*50}")


def _process_fir(filepath, filename, agency, case, officer, official_rec_num):
    """Process a FIR text file."""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    sr = SourceRecord(
        source_type='FIR', source_file=filename,
        record_index=1, raw_content=content,
        uploading_agency_id=agency.id,
        uploading_officer=officer,
        official_record_number=official_rec_num,
        case_id=case.id, status='PROCESSED',
    )
    db.session.add(sr)
    db.session.flush()
    
    extracted = extract_entities_from_text(content)
    for ent in extracted:
        entity = Entity(
            entity_type=ent['entity_type'], value=ent['value'],
            confidence=ent.get('confidence'), source_record_id=sr.id,
            case_id=case.id,
        )
        db.session.add(entity)


def _process_csv(filepath, filename, source_type, agency, case, officer, official_rec_prefix):
    """Process a CSV file (CDR or transaction)."""
    with open(filepath, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        rows = list(reader)
    
    for idx, row in enumerate(rows):
        raw_content = ', '.join(f"{k}: {v}" for k, v in row.items())
        record_date = None
        if 'date' in row:
            try:
                record_date = datetime.strptime(row['date'].strip(), '%Y-%m-%d')
            except ValueError:
                pass
        
        sr = SourceRecord(
            source_type=source_type, source_file=filename,
            record_index=idx + 1, raw_content=raw_content,
            record_date=record_date,
            uploading_agency_id=agency.id,
            uploading_officer=officer,
            official_record_number=f"{official_rec_prefix}-{idx+1:03d}",
            case_id=case.id, status='PROCESSED',
        )
        db.session.add(sr)
        db.session.flush()
        
        if source_type == 'CDR':
            ents = extract_entities_from_cdr_row(row)
            entity_objs = {}
            for ent in ents:
                e = Entity(entity_type=ent['entity_type'], value=ent['value'],
                           confidence=ent.get('confidence'), source_record_id=sr.id,
                           case_id=case.id)
                db.session.add(e)
                db.session.flush()
                entity_objs[ent['value']] = e
            
            caller_e = entity_objs.get(str(row.get('caller','')).strip())
            receiver_e = entity_objs.get(str(row.get('receiver','')).strip())
            if caller_e and receiver_e:
                db.session.add(Relationship(
                    entity_a_id=caller_e.id, entity_b_id=receiver_e.id,
                    relationship_type='CALLED', relationship_date=record_date,
                    source_record_id=sr.id,
                ))
        
        elif source_type == 'TRANSACTION':
            ents = extract_entities_from_transaction_row(row)
            entity_objs = {}
            for ent in ents:
                e = Entity(entity_type=ent['entity_type'], value=ent['value'],
                           confidence=ent.get('confidence'), source_record_id=sr.id,
                           case_id=case.id)
                db.session.add(e)
                db.session.flush()
                entity_objs[ent['value']] = e
            
            from_e = entity_objs.get(str(row.get('from_account','')).strip())
            to_e = entity_objs.get(str(row.get('to_account','')).strip())
            if from_e and to_e:
                db.session.add(Relationship(
                    entity_a_id=from_e.id, entity_b_id=to_e.id,
                    relationship_type='TRANSFERRED', relationship_date=record_date,
                    source_record_id=sr.id,
                ))


def _build_fir_relationships():
    """
    Build relationships between PERSON entities and their associated identifiers
    (PHONE, VEHICLE, ACCOUNT, CASE) found within the same FIR source record.
    Also create MET relationships between persons in the same FIR,
    and tag COMPLAINANT, VICTIM, and SUSPECT roles connecting to cases.
    """
    fir_records = SourceRecord.query.filter_by(source_type='FIR').all()
    
    complainants_map = {
        'fir_case_001.txt': ['Suresh Malhotra'],
        'fir_case_002.txt': ['Deputy Director K.R. Menon', 'K.R. Menon', 'Intelligence Bureau'],
        'fir_case_003.txt': ['Manager, Axis Bank', 'Branch Manager, Axis Bank'],
    }

    suspects_map = {
        'fir_case_001.txt': ['Vikram Sharma', 'Priya Deshmukh', 'Deepak Joshi'],
        'fir_case_002.txt': ['Vikramaditya Sharma', 'Farhan Qureshi', 'Anand Verma', 'Meena Kumari'],
        'fir_case_003.txt': ['Rajesh Kumar', 'Sunil Yadav', 'Harpreet Singh'],
    }
    
    for sr in fir_records:
        entities = Entity.query.filter_by(source_record_id=sr.id).all()
        persons = [e for e in entities if e.entity_type == 'PERSON']
        others = [e for e in entities if e.entity_type != 'PERSON']
        
        # Person -> identifier & case role relationships
        for p in persons:
            for o in others:
                rel_type = {
                    'PHONE': 'USED', 'VEHICLE': 'USED', 'ACCOUNT': 'USED',
                    'LOCATION': 'VISITED', 'CASE': 'MENTIONED_IN',
                }.get(o.entity_type, 'MET')

                if o.entity_type == 'CASE':
                    c_list = complainants_map.get(sr.source_file, [])
                    s_list = suspects_map.get(sr.source_file, [])
                    
                    if any(c.lower() in p.value.lower() for c in c_list):
                        rel_type = 'COMPLAINANT'
                    elif any(s.lower() in p.value.lower() for s in s_list):
                        rel_type = 'SUSPECT'
                
                db.session.add(Relationship(
                    entity_a_id=p.id, entity_b_id=o.id,
                    relationship_type=rel_type, source_record_id=sr.id,
                ))
        
        # Person <-> Person MET relationships
        for i, p1 in enumerate(persons):
            for p2 in persons[i+1:]:
                db.session.add(Relationship(
                    entity_a_id=p1.id, entity_b_id=p2.id,
                    relationship_type='MET', source_record_id=sr.id,
                ))


def _evaluate_aliases():
    """
    Find PERSON entities with high name similarity AND shared identifiers.
    """
    persons = Entity.query.filter_by(entity_type='PERSON').all()
    
    # Build person -> identifiers
    person_ids = {}
    for p in persons:
        rels = Relationship.query.filter(
            (Relationship.entity_a_id == p.id) | (Relationship.entity_b_id == p.id)
        ).all()
        identifiers = set()
        for r in rels:
            other_id = r.entity_b_id if r.entity_a_id == p.id else r.entity_a_id
            other = Entity.query.get(other_id)
            if other and other.entity_type in ('PHONE', 'VEHICLE', 'ACCOUNT'):
                identifiers.add((other.entity_type, other.value))
        person_ids[p.id] = identifiers
    
    count = 0
    seen_pairs = set()
    
    for i, p1 in enumerate(persons):
        for p2 in persons[i+1:]:
            if p1.value.upper() == p2.value.upper():
                continue
            pair = (min(p1.id, p2.id), max(p1.id, p2.id))
            if pair in seen_pairs:
                continue
            
            score = fuzz.WRatio(p1.value, p2.value)
            if score < 85:
                continue
            
            shared = person_ids.get(p1.id, set()) & person_ids.get(p2.id, set())
            if not shared:
                continue
            
            shared_str = '; '.join(f"{t}: {v}" for t, v in shared)
            db.session.add(AliasMatch(
                entity_a_id=p1.id, entity_b_id=p2.id,
                similarity_score=score / 100.0,
                shared_identifier=shared_str, status='PENDING',
            ))
            seen_pairs.add(pair)
            count += 1
    
    return count


if __name__ == '__main__':
    seed()

