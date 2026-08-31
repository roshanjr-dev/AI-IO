"""
AI-IO — Cases & Agencies Blueprint
Provides agency identity listings, Case Leaderboard triage analytics,
and case-scoped graph retrieval.
"""
from flask import Blueprint, request, jsonify
from models import Agency, Case, Entity, Relationship, AliasMatch, SourceRecord
from extensions import db
from graph_engine import build_graph, compute_centrality, compute_priority_score

cases_bp = Blueprint('cases', __name__)


@cases_bp.route('/agencies', methods=['GET'])
def list_agencies():
    """List all registered agencies / police stations."""
    agencies = Agency.query.all()
    return jsonify([a.to_dict() for a in agencies])


@cases_bp.route('/cases/leaderboard', methods=['GET'])
def case_leaderboard():
    """
    Get Case Leaderboard triage view.
    Sorted descending by count of distinct connected entities or max priority score.
    Supports optional agency_id filtering (or show_all=true).
    """
    agency_id = request.args.get('agency_id', type=int)
    show_all = request.args.get('show_all', 'false').lower() in ('true', '1')

    query = Case.query
    if agency_id and not show_all:
        # Filter cases connected to this agency
        agency = Agency.query.get(agency_id)
        if agency:
            query = query.filter(Case.station == agency.name)

    cases = query.all()

    # Load full graph for scoring entities
    all_entities = [e.to_dict() for e in Entity.query.all()]
    all_relationships = [r.to_dict() for r in Relationship.query.all()]
    confirmed_aliases = [a.to_dict() for a in AliasMatch.query.filter_by(status='CONFIRMED').all()]

    G, merge_map = build_graph(all_entities, all_relationships, confirmed_aliases)
    betweenness, degree_cent = compute_centrality(G)
    entity_lookup = {e['id']: e for e in all_entities}

    # Pre-calculate priority scores for PERSON entities in the graph
    person_scores = {}
    for nid in G.nodes():
        if G.nodes[nid].get('entity_type') == 'PERSON':
            score, breakdown = compute_priority_score(G, nid, betweenness, degree_cent, entity_lookup, all_relationships)
            person_scores[nid] = (score, breakdown)

    leaderboard = []
    for c in cases:
        c_dict = c.to_dict()
        
        # Get entities directly linked to this case or source records of this case
        c_entities = Entity.query.filter(
            (Entity.case_id == c.id) |
            (Entity.source_record_id.in_(
                db.session.query(SourceRecord.id).filter(SourceRecord.case_id == c.id)
            ))
        ).all()

        entity_ids = {e.id for e in c_entities}
        resolved_graph_nodes = set()
        for eid in entity_ids:
            cur = eid
            while cur in merge_map:
                cur = merge_map[cur]
            if cur in G:
                resolved_graph_nodes.add(cur)

        # Count distinct relationships linked to this case
        c_rels_count = Relationship.query.filter(
            (Relationship.entity_a_id.in_(entity_ids)) |
            (Relationship.entity_b_id.in_(entity_ids))
        ).count()

        # Compute max priority score among connected entities
        max_score = 0.0
        max_breakdown = None
        for nid in resolved_graph_nodes:
            if nid in person_scores:
                sc, bd = person_scores[nid]
                if sc > max_score:
                    max_score = sc
                    max_breakdown = bd

        c_dict['entity_count'] = len(entity_ids)
        c_dict['relationship_count'] = c_rels_count
        c_dict['graph_node_count'] = len(resolved_graph_nodes)
        c_dict['max_priority_score'] = round(max_score, 1)
        c_dict['max_priority_breakdown'] = max_breakdown

        leaderboard.append(c_dict)

    # Sort descending by relationship_count (primary) and max_priority_score (secondary)
    leaderboard.sort(key=lambda x: (x['relationship_count'], x['max_priority_score']), reverse=True)

    return jsonify(leaderboard)


@cases_bp.route('/graph/case/<int:case_id>', methods=['GET'])
def get_case_graph(case_id):
    """
    Get scoped graph nodes and edges for a specific case.
    """
    case = Case.query.get_or_404(case_id)

    c_entities = Entity.query.filter(
        (Entity.case_id == case.id) |
        (Entity.source_record_id.in_(
            db.session.query(SourceRecord.id).filter(SourceRecord.case_id == case.id)
        ))
    ).all()
    entity_ids = {e.id for e in c_entities}

    all_entities = [e.to_dict() for e in Entity.query.all()]
    all_relationships = [r.to_dict() for r in Relationship.query.all()]
    confirmed_aliases = [a.to_dict() for a in AliasMatch.query.filter_by(status='CONFIRMED').all()]

    G, merge_map = build_graph(all_entities, all_relationships, confirmed_aliases)
    betweenness, degree_cent = compute_centrality(G)
    entity_lookup = {e['id']: e for e in all_entities}

    target_nodes = set()
    for eid in entity_ids:
        cur = eid
        while cur in merge_map:
            cur = merge_map[cur]
        if cur in G:
            target_nodes.add(cur)

    # Include 1-hop neighbors connected to these case entities
    sub_nodes = set(target_nodes)
    for tn in target_nodes:
        sub_nodes.update(G.neighbors(tn))

    subG = G.subgraph(sub_nodes)

    nodes = []
    for nid in subG.nodes():
        nd = subG.nodes[nid]
        merged = [entity_lookup[eid]['value'] for eid, c in merge_map.items() if c == nid and eid in entity_lookup]
        
        # Check if node belongs to a different station/agency
        node_station = None
        orig_e = entity_lookup.get(nid)
        if orig_e:
            node_station = orig_e.get('station')

        node = {
            'id': nid,
            'entity_type': nd.get('entity_type', 'UNKNOWN'),
            'value': nd.get('value', ''),
            'confidence': nd.get('confidence'),
            'degree': subG.degree(nid),
            'betweenness': round(betweenness.get(nid, 0), 4),
            'merged_aliases': merged,
            'station': node_station,
            'is_case_entity': nid in target_nodes,
        }

        if nd.get('entity_type') == 'PERSON':
            score, breakdown = compute_priority_score(G, nid, betweenness, degree_cent, entity_lookup, all_relationships)
            node['priority_score'] = score
            node['priority_breakdown'] = breakdown

        nodes.append(node)

    edges = []
    for u, v, data in subG.edges(data=True):
        u_station = entity_lookup.get(u, {}).get('station')
        v_station = entity_lookup.get(v, {}).get('station')
        is_cross_agency = u_station and v_station and u_station != v_station

        edges.append({
            'source': u,
            'target': v,
            'weight': data.get('weight', 1),
            'relationship_type': data.get('relationship_type', ''),
            'relationship_types': data.get('relationship_types', []),
            'relationship_ids': data.get('relationship_ids', []),
            'is_cross_agency': is_cross_agency,
            'cross_agency_label': f"Cross-agency link — {u_station} <-> {v_station}" if is_cross_agency else None,
        })

    return jsonify({
        'case': case.to_dict(),
        'nodes': nodes,
        'edges': edges,
        'stats': {'total_nodes': len(nodes), 'total_edges': len(edges)}
    })
