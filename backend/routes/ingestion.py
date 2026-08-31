"""
AI-IO — Ingestion Blueprint
Handles file upload, parsing into source_records, and triggering entity extraction.
"""
import os
import csv
import io
from datetime import datetime
from flask import Blueprint, request, jsonify, current_app
from models import SourceRecord, Entity, Relationship
from extensions import db

from nlp_engine import (
    extract_entities_from_text,
    extract_entities_from_cdr_row,
    extract_entities_from_transaction_row,
)

ingestion_bp = Blueprint('ingestion', __name__)


from models import SourceRecord, Entity, Relationship, Agency, Case


@ingestion_bp.route('/upload', methods=['POST'])
def upload_file():
    """
    Upload a file (.txt for FIR/surveillance, .csv for CDR/transactions).
    Parses into source_records and extracts entities with station/case provenance.
    """
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()

    # Reject unsupported file types inline
    if ext not in ('.csv', '.txt', '.text'):
        return jsonify({
            'error': f'Unsupported file format "{ext}". Only text (.txt) and CSV (.csv) files are supported for ingestion.'
        }), 400

    source_type = request.form.get('source_type', '').upper()
    uploading_agency_id = request.form.get('agency_id', type=int)
    uploading_officer = request.form.get('uploading_officer', '')
    official_record_number = request.form.get('official_record_number', '').strip()
    case_id = request.form.get('case_id', type=int)
    force_update = request.form.get('force_update', 'false').lower() in ('true', '1')

    # Duplicate check for official_record_number
    if official_record_number and not force_update:
        existing_record = SourceRecord.query.filter_by(official_record_number=official_record_number).first()
        if existing_record:
            return jsonify({
                'duplicate_found': True,
                'existing_record_id': existing_record.id,
                'official_record_number': official_record_number,
                'error': f'Duplicate record detected for official reference "{official_record_number}". Choose to view existing record or upload as an update.',
            }), 409

    if not source_type:
        fname_lower = filename.lower()
        if 'fir' in fname_lower or 'case' in fname_lower:
            source_type = 'FIR'
        elif 'cdr' in fname_lower or 'call' in fname_lower:
            source_type = 'CDR'
        elif 'transaction' in fname_lower or 'bank' in fname_lower:
            source_type = 'TRANSACTION'
        elif 'surveillance' in fname_lower:
            source_type = 'SURVEILLANCE'
        else:
            source_type = 'FIR'
    
    # Save file
    upload_dir = current_app.config['UPLOAD_FOLDER']
    filepath = os.path.join(upload_dir, filename)
    file.save(filepath)

    # Track pre-existing entities in the system to calculate match summary
    pre_existing_entities = { (e.entity_type, e.value.upper()): e.to_dict() for e in Entity.query.all() }
    
    stats = {
        'filename': filename,
        'source_type': source_type,
        'official_record_number': official_record_number,
        'source_records_created': 0,
        'entities_extracted': 0,
        'relationships_created': 0,
        'matched_existing_entities': 0,
        'matched_entities_list': [],
        'status': 'PROCESSED',
    }
    
    try:
        context = {
            'agency_id': uploading_agency_id,
            'officer': uploading_officer,
            'official_record_number': official_record_number,
            'case_id': case_id,
            'pre_existing': pre_existing_entities,
        }

        if ext == '.csv':
            stats = _process_csv(filepath, filename, source_type, stats, context)
        else:
            stats = _process_text(filepath, filename, source_type, stats, context)
        
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500
    
    return jsonify({
        'message': 'File processed successfully',
        'stats': stats,
    }), 201


def _process_text(filepath, filename, source_type, stats, context):
    """Process a text file (FIR, surveillance log)."""
    with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()
    
    sr = SourceRecord(
        source_type=source_type,
        source_file=filename,
        record_index=1,
        raw_content=content,
        record_date=_try_parse_date_from_text(content),
        uploading_agency_id=context.get('agency_id'),
        uploading_officer=context.get('officer'),
        official_record_number=context.get('official_record_number'),
        case_id=context.get('case_id'),
        status='PROCESSED',
    )
    db.session.add(sr)
    db.session.flush()
    stats['source_records_created'] += 1
    
    extracted = extract_entities_from_text(content)
    entity_map = {}
    matched_keys = set()
    confidences = []
    
    for ent in extracted:
        conf = ent.get('confidence', 1.0)
        confidences.append(conf)

        entity = Entity(
            entity_type=ent['entity_type'],
            value=ent['value'],
            confidence=conf,
            source_record_id=sr.id,
            case_id=context.get('case_id'),
        )
        db.session.add(entity)
        db.session.flush()
        entity_map[(ent['entity_type'], ent['value'])] = entity
        stats['entities_extracted'] += 1

        key = (ent['entity_type'], ent['value'].upper())
        if key in context['pre_existing'] and key not in matched_keys:
            matched_keys.add(key)
            stats['matched_entities_list'].append(context['pre_existing'][key])

    stats['matched_existing_entities'] = len(matched_keys)

    # Flag NEEDS_REVIEW if zero entities or all low confidence (< 0.5)
    if stats['entities_extracted'] == 0 or (confidences and all(c < 0.5 for c in confidences)):
        sr.status = 'NEEDS_REVIEW'
        stats['status'] = 'NEEDS_REVIEW'

    # Build relationships
    person_entities = [e for e in extracted if e['entity_type'] == 'PERSON']
    non_person_entities = [e for e in extracted if e['entity_type'] != 'PERSON']
    
    for person in person_entities:
        person_entity = entity_map.get(('PERSON', person['value']))
        if not person_entity:
            continue
        
        for other in non_person_entities:
            other_entity = entity_map.get((other['entity_type'], other['value']))
            if not other_entity:
                continue
            
            rel_type = {
                'PHONE': 'USED', 'VEHICLE': 'USED', 'ACCOUNT': 'USED',
                'LOCATION': 'VISITED', 'CASE': 'MENTIONED_IN',
            }.get(other['entity_type'], 'MET')

            rel = Relationship(
                entity_a_id=person_entity.id,
                entity_b_id=other_entity.id,
                relationship_type=rel_type,
                source_record_id=sr.id,
            )
            db.session.add(rel)
            stats['relationships_created'] += 1
    
    for i, p1 in enumerate(person_entities):
        for p2 in person_entities[i+1:]:
            e1 = entity_map.get(('PERSON', p1['value']))
            e2 = entity_map.get(('PERSON', p2['value']))
            if e1 and e2:
                rel = Relationship(
                    entity_a_id=e1.id, entity_b_id=e2.id,
                    relationship_type='MET', source_record_id=sr.id,
                )
                db.session.add(rel)
                stats['relationships_created'] += 1
    
    return stats


def _process_csv(filepath, filename, source_type, stats, context):
    """Process a CSV file (CDR or bank transactions)."""
    with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
        reader = csv.DictReader(f)
        rows = list(reader)
    
    matched_keys = set()
    confidences = []

    for idx, row in enumerate(rows):
        raw_content = ', '.join(f"{k}: {v}" for k, v in row.items())
        record_date = _try_parse_date(row['date']) if 'date' in row else None
        
        rec_num = context.get('official_record_number')
        if rec_num:
            rec_num = f"{rec_num}-{idx+1:03d}"

        sr = SourceRecord(
            source_type=source_type,
            source_file=filename,
            record_index=idx + 1,
            raw_content=raw_content,
            record_date=record_date,
            uploading_agency_id=context.get('agency_id'),
            uploading_officer=context.get('officer'),
            official_record_number=rec_num,
            case_id=context.get('case_id'),
            status='PROCESSED',
        )
        db.session.add(sr)
        db.session.flush()
        stats['source_records_created'] += 1
        
        if source_type == 'CDR':
            ents = extract_entities_from_cdr_row(row)
        elif source_type == 'TRANSACTION':
            ents = extract_entities_from_transaction_row(row)
        else:
            ents = []

        entity_objs = {}
        for ent in ents:
            conf = ent.get('confidence', 1.0)
            confidences.append(conf)

            e = Entity(
                entity_type=ent['entity_type'], value=ent['value'],
                confidence=conf, source_record_id=sr.id,
                case_id=context.get('case_id'),
            )
            db.session.add(e)
            db.session.flush()
            entity_objs[ent['value']] = e
            stats['entities_extracted'] += 1

            key = (ent['entity_type'], ent['value'].upper())
            if key in context['pre_existing'] and key not in matched_keys:
                matched_keys.add(key)
                stats['matched_entities_list'].append(context['pre_existing'][key])

        if source_type == 'CDR':
            caller_e = entity_objs.get(str(row.get('caller','')).strip())
            receiver_e = entity_objs.get(str(row.get('receiver','')).strip())
            if caller_e and receiver_e:
                db.session.add(Relationship(
                    entity_a_id=caller_e.id, entity_b_id=receiver_e.id,
                    relationship_type='CALLED', relationship_date=record_date,
                    source_record_id=sr.id,
                ))
                stats['relationships_created'] += 1

        elif source_type == 'TRANSACTION':
            from_e = entity_objs.get(str(row.get('from_account','')).strip())
            to_e = entity_objs.get(str(row.get('to_account','')).strip())
            if from_e and to_e:
                db.session.add(Relationship(
                    entity_a_id=from_e.id, entity_b_id=to_e.id,
                    relationship_type='TRANSFERRED', relationship_date=record_date,
                    source_record_id=sr.id,
                ))
                stats['relationships_created'] += 1

    stats['matched_existing_entities'] = len(matched_keys)
    if stats['entities_extracted'] == 0 or (confidences and all(c < 0.5 for c in confidences)):
        stats['status'] = 'NEEDS_REVIEW'

    return stats



def _process_cdr_row(row, sr, stats):
    """Process a single CDR row: create PHONE entities and CALLED relationship."""
    entities_data = extract_entities_from_cdr_row(row)
    entity_objects = {}
    
    for ent in entities_data:
        entity = Entity(
            entity_type=ent['entity_type'],
            value=ent['value'],
            confidence=ent.get('confidence'),
            source_record_id=sr.id,
        )
        db.session.add(entity)
        db.session.flush()
        entity_objects[ent['value']] = entity
        stats['entities_extracted'] += 1
    
    # Create CALLED relationship between caller and receiver
    caller_val = str(row.get('caller', '')).strip()
    receiver_val = str(row.get('receiver', '')).strip()
    
    caller_entity = entity_objects.get(caller_val)
    receiver_entity = entity_objects.get(receiver_val)
    
    if caller_entity and receiver_entity:
        rel = Relationship(
            entity_a_id=caller_entity.id,
            entity_b_id=receiver_entity.id,
            relationship_type='CALLED',
            relationship_date=sr.record_date,
            source_record_id=sr.id,
        )
        db.session.add(rel)
        stats['relationships_created'] += 1
    
    # Link IMEI to phone numbers
    caller_imei = str(row.get('caller_imei', '')).strip()
    receiver_imei = str(row.get('receiver_imei', '')).strip()
    
    if caller_imei and caller_entity:
        imei_entity = entity_objects.get(f'IMEI:{caller_imei}')
        if imei_entity:
            rel = Relationship(
                entity_a_id=caller_entity.id,
                entity_b_id=imei_entity.id,
                relationship_type='USED',
                relationship_date=sr.record_date,
                source_record_id=sr.id,
            )
            db.session.add(rel)
            stats['relationships_created'] += 1
    
    if receiver_imei and receiver_entity:
        imei_entity = entity_objects.get(f'IMEI:{receiver_imei}')
        if imei_entity:
            rel = Relationship(
                entity_a_id=receiver_entity.id,
                entity_b_id=imei_entity.id,
                relationship_type='USED',
                relationship_date=sr.record_date,
                source_record_id=sr.id,
            )
            db.session.add(rel)
            stats['relationships_created'] += 1


def _process_transaction_row(row, sr, stats):
    """Process a single bank transaction row."""
    entities_data = extract_entities_from_transaction_row(row)
    entity_objects = {}
    
    for ent in entities_data:
        entity = Entity(
            entity_type=ent['entity_type'],
            value=ent['value'],
            confidence=ent.get('confidence'),
            source_record_id=sr.id,
        )
        db.session.add(entity)
        db.session.flush()
        entity_objects[ent['value']] = entity
        stats['entities_extracted'] += 1
    
    # Create TRANSFERRED relationship
    from_acc = str(row.get('from_account', '')).strip()
    to_acc = str(row.get('to_account', '')).strip()
    
    from_entity = entity_objects.get(from_acc)
    to_entity = entity_objects.get(to_acc)
    
    if from_entity and to_entity:
        rel = Relationship(
            entity_a_id=from_entity.id,
            entity_b_id=to_entity.id,
            relationship_type='TRANSFERRED',
            relationship_date=sr.record_date,
            source_record_id=sr.id,
        )
        db.session.add(rel)
        stats['relationships_created'] += 1


def _try_parse_date(date_str):
    """Try to parse a date string in various formats."""
    formats = ['%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%Y/%m/%d', '%d-%b-%Y']
    for fmt in formats:
        try:
            return datetime.strptime(date_str.strip(), fmt)
        except (ValueError, AttributeError):
            continue
    return None


def _try_parse_date_from_text(text):
    """Try to extract a date from FIR text content."""
    import re
    patterns = [
        r'(\d{2}-\w{3}-\d{4})',
        r'(\d{2}/\d{2}/\d{4})',
        r'(\d{4}-\d{2}-\d{2})',
    ]
    for pattern in patterns:
        match = re.search(pattern, text)
        if match:
            return _try_parse_date(match.group(1))
    return None


@ingestion_bp.route('/records', methods=['GET'])
def list_records():
    """List all source records with optional filtering."""
    source_type = request.args.get('source_type')
    
    query = SourceRecord.query
    if source_type:
        query = query.filter_by(source_type=source_type.upper())
    
    records = query.order_by(SourceRecord.id.desc()).all()
    return jsonify([r.to_dict() for r in records])


@ingestion_bp.route('/stats', methods=['GET'])
def ingestion_stats():
    """Get overall ingestion statistics."""
    total_records = SourceRecord.query.count()
    total_entities = Entity.query.count()
    total_relationships = Relationship.query.count()
    
    by_type = db.session.query(
        SourceRecord.source_type,
        db.func.count(SourceRecord.id)
    ).group_by(SourceRecord.source_type).all()
    
    entity_by_type = db.session.query(
        Entity.entity_type,
        db.func.count(Entity.id)
    ).group_by(Entity.entity_type).all()
    
    return jsonify({
        'total_source_records': total_records,
        'total_entities': total_entities,
        'total_relationships': total_relationships,
        'records_by_type': {t: c for t, c in by_type},
        'entities_by_type': {t: c for t, c in entity_by_type},
    })
