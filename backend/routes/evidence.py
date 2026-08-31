"""
AI-IO — Evidence Blueprint
Provides provenance trace: given a node or edge, return the exact source records.
"""
from flask import Blueprint, request, jsonify
from models import Entity, Relationship, SourceRecord
from extensions import db


evidence_bp = Blueprint('evidence', __name__)


@evidence_bp.route('/node/<int:entity_id>', methods=['GET'])
def node_evidence(entity_id):
    """Get all source records for an entity and its relationships."""
    entity = Entity.query.get_or_404(entity_id)
    
    # Direct source record
    source_ids = {entity.source_record_id}
    
    # All relationships involving this entity
    rels = Relationship.query.filter(
        (Relationship.entity_a_id == entity_id) | (Relationship.entity_b_id == entity_id)
    ).all()
    
    for r in rels:
        source_ids.add(r.source_record_id)
    
    sources = SourceRecord.query.filter(SourceRecord.id.in_(source_ids)).all()
    
    return jsonify({
        'entity': entity.to_dict(),
        'source_records': [s.to_dict() for s in sources],
        'relationship_count': len(rels),
    })


@evidence_bp.route('/edge/<int:relationship_id>', methods=['GET'])
def edge_evidence(relationship_id):
    """Get the source record for a specific relationship."""
    rel = Relationship.query.get_or_404(relationship_id)
    source = SourceRecord.query.get(rel.source_record_id)
    entity_a = Entity.query.get(rel.entity_a_id)
    entity_b = Entity.query.get(rel.entity_b_id)
    
    return jsonify({
        'relationship': rel.to_dict(),
        'entity_a': entity_a.to_dict() if entity_a else None,
        'entity_b': entity_b.to_dict() if entity_b else None,
        'source_record': source.to_dict() if source else None,
    })


@evidence_bp.route('/edges', methods=['POST'])
def bulk_edge_evidence():
    """Get source records for multiple relationship IDs."""
    data = request.get_json()
    rel_ids = data.get('relationship_ids', [])
    
    results = []
    for rid in rel_ids:
        rel = Relationship.query.get(rid)
        if not rel:
            continue
        source = SourceRecord.query.get(rel.source_record_id)
        entity_a = Entity.query.get(rel.entity_a_id)
        entity_b = Entity.query.get(rel.entity_b_id)
        results.append({
            'relationship': rel.to_dict(),
            'entity_a': entity_a.to_dict() if entity_a else None,
            'entity_b': entity_b.to_dict() if entity_b else None,
            'source_record': source.to_dict() if source else None,
        })
    
    return jsonify(results)
