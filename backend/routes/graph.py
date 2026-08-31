"""
AI-IO — Graph Blueprint
Builds NetworkX graph from DB state, returns nodes/edges as JSON.
"""
from flask import Blueprint, request, jsonify
from models import Entity, Relationship, AliasMatch
from extensions import db
from graph_engine import build_graph, compute_centrality, find_hidden_bridges, compute_priority_score


graph_bp = Blueprint('graph', __name__)


@graph_bp.route('/', methods=['GET'])
def get_graph():
    entities = [e.to_dict() for e in db.session.query(Entity).all()]
    relationships = [r.to_dict() for r in db.session.query(Relationship).all()]
    alias_matches = [a.to_dict() for a in db.session.query(AliasMatch).filter_by(status='CONFIRMED').all()]
    
    G, merge_map = build_graph(entities, relationships, alias_matches)
    betweenness, degree_cent = compute_centrality(G)
    bridges = find_hidden_bridges(G, betweenness, top_n=5)
    bridge_ids = {b['node_id'] for b in bridges}
    entity_lookup = {e['id']: e for e in entities}
    
    nodes = []
    for nid in G.nodes():
        nd = G.nodes[nid]
        merged = [entity_lookup[eid]['value'] for eid, c in merge_map.items() if c == nid and eid in entity_lookup]
        node = {
            'id': nid, 'entity_type': nd.get('entity_type','UNKNOWN'),
            'value': nd.get('value',''), 'confidence': nd.get('confidence'),
            'degree': G.degree(nid),
            'betweenness': round(betweenness.get(nid,0),4),
            'degree_centrality': round(degree_cent.get(nid,0),4),
            'is_bridge': nid in bridge_ids, 'merged_aliases': merged,
        }
        if nd.get('entity_type') == 'PERSON':
            score, breakdown = compute_priority_score(G, nid, betweenness, degree_cent, entity_lookup, relationships)
            node['priority_score'] = score
            node['priority_breakdown'] = breakdown
        nodes.append(node)
    
    edges = []
    for u,v,data in G.edges(data=True):
        edges.append({
            'source': u, 'target': v, 'weight': data.get('weight',1),
            'relationship_type': data.get('relationship_type',''),
            'relationship_types': data.get('relationship_types',[]),
            'relationship_ids': data.get('relationship_ids',[]),
            'source_record_id': data.get('source_record_id'),
        })
    
    return jsonify({'nodes': nodes, 'edges': edges, 'stats': {'total_nodes': len(nodes), 'total_edges': len(edges), 'bridge_count': len(bridges)}})


@graph_bp.route('/node/<int:node_id>', methods=['GET'])
def get_node_details(node_id):
    entities = [e.to_dict() for e in db.session.query(Entity).all()]
    relationships = [r.to_dict() for r in db.session.query(Relationship).all()]
    alias_matches = [a.to_dict() for a in db.session.query(AliasMatch).filter_by(status='CONFIRMED').all()]

    G, merge_map = build_graph(entities, relationships, alias_matches)
    
    resolved_id = node_id
    while resolved_id in merge_map:
        resolved_id = merge_map[resolved_id]
    if resolved_id not in G:
        return jsonify({'error': 'Node not found'}), 404
    
    betweenness, degree_cent = compute_centrality(G)
    entity_lookup = {e['id']: e for e in entities}
    nd = G.nodes[resolved_id]
    
    neighbors = []
    for nb in G.neighbors(resolved_id):
        n_data = G.nodes[nb]
        e_data = G[resolved_id][nb]
        neighbors.append({'id': nb, 'entity_type': n_data.get('entity_type'), 'value': n_data.get('value'), 'relationship_types': e_data.get('relationship_types',[]), 'edge_weight': e_data.get('weight',1)})
    
    score, breakdown = compute_priority_score(G, resolved_id, betweenness, degree_cent, entity_lookup, relationships)
    
    return jsonify({'id': resolved_id, 'entity_type': nd.get('entity_type'), 'value': nd.get('value'), 'degree': G.degree(resolved_id), 'betweenness': round(betweenness.get(resolved_id,0),4), 'priority_score': score, 'priority_breakdown': breakdown, 'neighbors': neighbors, 'source_record_id': nd.get('source_record_id')})
