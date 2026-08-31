"""
AI-IO — Alias Blueprint
Handles alias match queue: list pending, confirm, reject.
"""
from datetime import datetime
from flask import Blueprint, request, jsonify
from models import Entity, AliasMatch
from extensions import db
from rapidfuzz import fuzz


alias_bp = Blueprint('alias', __name__)


@alias_bp.route('/pending', methods=['GET'])
def get_pending():
    matches = AliasMatch.query.filter_by(status='PENDING').all()
    results = []
    for m in matches:
        d = m.to_dict()
        ea = Entity.query.get(m.entity_a_id)
        eb = Entity.query.get(m.entity_b_id)
        d['entity_a'] = ea.to_dict() if ea else None
        d['entity_b'] = eb.to_dict() if eb else None
        results.append(d)
    return jsonify(results)


@alias_bp.route('/all', methods=['GET'])
def get_all():
    matches = AliasMatch.query.all()
    results = []
    for m in matches:
        d = m.to_dict()
        ea = Entity.query.get(m.entity_a_id)
        eb = Entity.query.get(m.entity_b_id)
        d['entity_a'] = ea.to_dict() if ea else None
        d['entity_b'] = eb.to_dict() if eb else None
        results.append(d)
    return jsonify(results)


@alias_bp.route('/<int:match_id>/confirm', methods=['POST'])
def confirm_match(match_id):
    data = request.get_json() or {}
    performed_by = data.get('performed_by', 'Officer')

    m = AliasMatch.query.get_or_404(match_id)
    m.status = 'CONFIRMED'
    m.reviewed_at = datetime.utcnow()
    
    log = AliasReviewLog(alias_match_id=m.id, action='CONFIRMED', performed_by=performed_by)
    db.session.add(log)
    db.session.commit()
    return jsonify({'message': 'Alias confirmed', 'match': m.to_dict()})


@alias_bp.route('/<int:match_id>/reject', methods=['POST'])
def reject_match(match_id):
    data = request.get_json() or {}
    performed_by = data.get('performed_by', 'Officer')

    m = AliasMatch.query.get_or_404(match_id)
    m.status = 'REJECTED'
    m.reviewed_at = datetime.utcnow()

    log = AliasReviewLog(alias_match_id=m.id, action='REJECTED', performed_by=performed_by)
    db.session.add(log)
    db.session.commit()
    return jsonify({'message': 'Alias rejected', 'match': m.to_dict()})


@alias_bp.route('/<int:match_id>/reverse', methods=['POST'])
def reverse_match(match_id):
    data = request.get_json() or {}
    performed_by = data.get('performed_by', 'Officer')

    m = AliasMatch.query.get_or_404(match_id)
    m.status = 'PENDING'
    m.reviewed_at = datetime.utcnow()

    log = AliasReviewLog(alias_match_id=m.id, action='REVERSED', performed_by=performed_by)
    db.session.add(log)
    db.session.commit()
    return jsonify({'message': 'Alias decision reversed back to pending', 'match': m.to_dict()})



@alias_bp.route('/evaluate', methods=['POST'])
def evaluate_aliases():
    """
    Run alias evaluation on all PERSON entities.
    Requires BOTH high name similarity (>=85%) AND shared identifier.
    """
    persons = Entity.query.filter_by(entity_type='PERSON').all()
    all_entities = Entity.query.all()
    
    # Group entities by source record for identifier matching
    entities_by_source = {}
    for e in all_entities:
        if e.source_record_id not in entities_by_source:
            entities_by_source[e.source_record_id] = []
        entities_by_source[e.source_record_id].append(e)
    
    # Build person -> identifiers map
    from models import Relationship
    person_identifiers = {}
    for p in persons:
        identifiers = set()
        rels = Relationship.query.filter(
            (Relationship.entity_a_id == p.id) | (Relationship.entity_b_id == p.id)
        ).all()
        for r in rels:
            other_id = r.entity_b_id if r.entity_a_id == p.id else r.entity_a_id
            other = Entity.query.get(other_id)
            if other and other.entity_type in ('PHONE', 'VEHICLE', 'ACCOUNT'):
                identifiers.add((other.entity_type, other.value))
        person_identifiers[p.id] = identifiers
    
    new_matches = 0
    existing = set()
    for m in AliasMatch.query.all():
        existing.add((min(m.entity_a_id, m.entity_b_id), max(m.entity_a_id, m.entity_b_id)))
    
    for i, p1 in enumerate(persons):
        for p2 in persons[i+1:]:
            if p1.value.upper() == p2.value.upper():
                continue
            pair = (min(p1.id, p2.id), max(p1.id, p2.id))
            if pair in existing:
                continue
            
            score = fuzz.WRatio(p1.value, p2.value)
            if score < 85:
                continue
            
            # Must share at least one identifier
            shared = person_identifiers.get(p1.id, set()) & person_identifiers.get(p2.id, set())
            if not shared:
                continue
            
            shared_str = '; '.join(f"{t}: {v}" for t, v in shared)
            am = AliasMatch(
                entity_a_id=p1.id, entity_b_id=p2.id,
                similarity_score=score / 100.0,
                shared_identifier=shared_str,
                status='PENDING',
            )
            db.session.add(am)
            existing.add(pair)
            new_matches += 1
    
    db.session.commit()
    return jsonify({'message': f'Found {new_matches} new potential alias matches', 'new_matches': new_matches})
