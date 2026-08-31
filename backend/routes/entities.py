"""
AI-IO — Entities Blueprint
CRUD and search for extracted entities.
"""
from flask import Blueprint, request, jsonify
from models import Entity, SourceRecord
from extensions import db


entities_bp = Blueprint('entities', __name__)


@entities_bp.route('/', methods=['GET'])
def list_entities():
    """List entities with optional filtering by type."""
    entity_type = request.args.get('type')
    search = request.args.get('search')
    
    query = Entity.query
    
    if entity_type:
        query = query.filter_by(entity_type=entity_type.upper())
    
    if search:
        query = query.filter(Entity.value.ilike(f'%{search}%'))
    
    entities = query.order_by(Entity.id.desc()).all()
    return jsonify([e.to_dict() for e in entities])


@entities_bp.route('/<int:entity_id>', methods=['GET'])
def get_entity(entity_id):
    """Get a single entity with its source record."""
    entity = Entity.query.get_or_404(entity_id)
    result = entity.to_dict()
    result['source_record'] = entity.source_record.to_dict() if entity.source_record else None
    return jsonify(result)


@entities_bp.route('/types', methods=['GET'])
def entity_types():
    """Get all entity types and counts."""
    type_counts = db.session.query(
        Entity.entity_type,
        db.func.count(Entity.id)
    ).group_by(Entity.entity_type).all()
    
    return jsonify({t: c for t, c in type_counts})


@entities_bp.route('/unique', methods=['GET'])
def unique_entities():
    """Get unique entity values grouped by type (de-duplicated by value)."""
    entity_type = request.args.get('type')
    
    query = db.session.query(
        Entity.entity_type,
        Entity.value,
        db.func.count(Entity.id).label('occurrence_count'),
        db.func.min(Entity.id).label('first_id'),
        db.func.max(Entity.confidence).label('max_confidence'),
    ).group_by(Entity.entity_type, Entity.value)
    
    if entity_type:
        query = query.filter(Entity.entity_type == entity_type.upper())
    
    results = query.all()
    
    return jsonify([{
        'entity_type': r.entity_type,
        'value': r.value,
        'occurrence_count': r.occurrence_count,
        'first_id': r.first_id,
        'max_confidence': r.max_confidence,
    } for r in results])
