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


@ingestion_bp.route('/upload', methods=['POST'])
def upload_file():
    """
    Upload a file (.txt for FIR/surveillance, .csv for CDR/transactions).
    Parses into source_records and extracts entities.
    """
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    filename = file.filename
    source_type = request.form.get('source_type', '').upper()
    
    if not source_type:
        # Auto-detect based on filename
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
            source_type = 'FIR'  # Default
    
    # Save file
    upload_dir = current_app.config['UPLOAD_FOLDER']
    filepath = os.path.join(upload_dir, filename)
    file.save(filepath)
    
    # Parse based on file type
    ext = os.path.splitext(filename)[1].lower()
    
    stats = {
        'filename': filename,
        'source_type': source_type,
        'source_records_created': 0,
        'entities_extracted': 0,
        'relationships_created': 0,
    }
    
    try:
        if ext == '.csv':
            stats = _process_csv(filepath, filename, source_type, stats)
        elif ext in ('.txt', '.text'):
            stats = _process_text(filepath, filename, source_type, stats)
        else:
            return jsonify({'error': f'Unsupported file type: {ext}'}), 400
        
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500
    
    return jsonify({
        'message': 'File processed successfully',
        'stats': stats,
    }), 201


def _process_text(filepath, filename, source_type, stats):
    """Process a text file (FIR, surveillance log) line by line."""
    with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()
    
    lines = content.split('\n')
    
    # Create one source record per meaningful paragraph/block
    # Group lines into blocks (separated by empty lines)
    blocks = []
    current_block = []
    for i, line in enumerate(lines):
        if line.strip():
            current_block.append((i + 1, line))
        elif current_block:
            blocks.append(current_block)
            current_block = []
    if current_block:
        blocks.append(current_block)
    
    # Create source records and extract entities from the full content
    # Store full content as a single record for provenance
    sr = SourceRecord(
        source_type=source_type,
        source_file=filename,
        record_index=1,
        raw_content=content,
        record_date=_try_parse_date_from_text(content),
    )
    db.session.add(sr)
    db.session.flush()  # Get ID
    stats['source_records_created'] += 1
    
    # Extract entities from full text
    extracted = extract_entities_from_text(content)
    entity_map = {}
    
    for ent in extracted:
        entity = Entity(
            entity_type=ent['entity_type'],
            value=ent['value'],
            confidence=ent.get('confidence'),
            source_record_id=sr.id,
        )
        db.session.add(entity)
        db.session.flush()
        entity_map[(ent['entity_type'], ent['value'])] = entity
        stats['entities_extracted'] += 1
    
    # Create relationships between PERSON entities and other entities in the same source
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
            
            # Determine relationship type based on entity type
            if other['entity_type'] == 'PHONE':
                rel_type = 'USED'
            elif other['entity_type'] == 'VEHICLE':
                rel_type = 'USED'
            elif other['entity_type'] == 'LOCATION':
                rel_type = 'VISITED'
            elif other['entity_type'] == 'ACCOUNT':
                rel_type = 'USED'
            elif other['entity_type'] == 'CASE':
                rel_type = 'MENTIONED_IN'
            else:
                rel_type = 'MET'
            
            rel = Relationship(
                entity_a_id=person_entity.id,
                entity_b_id=other_entity.id,
                relationship_type=rel_type,
                source_record_id=sr.id,
            )
            db.session.add(rel)
            stats['relationships_created'] += 1
    
    # Create MET relationships between persons mentioned in the same document
    for i, p1 in enumerate(person_entities):
        for p2 in person_entities[i+1:]:
            e1 = entity_map.get(('PERSON', p1['value']))
            e2 = entity_map.get(('PERSON', p2['value']))
            if e1 and e2:
                rel = Relationship(
                    entity_a_id=e1.id,
                    entity_b_id=e2.id,
                    relationship_type='MET',
                    source_record_id=sr.id,
                )
                db.session.add(rel)
                stats['relationships_created'] += 1
    
    return stats


def _process_csv(filepath, filename, source_type, stats):
    """Process a CSV file (CDR or bank transactions)."""
    with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
        reader = csv.DictReader(f)
        rows = list(reader)
    
    for idx, row in enumerate(rows):
        raw_content = ', '.join(f"{k}: {v}" for k, v in row.items())
        
        # Parse date
        record_date = None
        if 'date' in row:
            record_date = _try_parse_date(row['date'])
        
        sr = SourceRecord(
            source_type=source_type,
            source_file=filename,
            record_index=idx + 1,
            raw_content=raw_content,
            record_date=record_date,
        )
        db.session.add(sr)
        db.session.flush()
        stats['source_records_created'] += 1
        
        if source_type == 'CDR':
            _process_cdr_row(row, sr, stats)
        elif source_type == 'TRANSACTION':
            _process_transaction_row(row, sr, stats)
    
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
