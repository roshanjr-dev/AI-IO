"""
AI-IO — Analytics Blueprint
Hidden bridges, cross-case paths, investigation gaps, financial anomalies.
"""
from datetime import datetime
from flask import Blueprint, jsonify, request
from models import Entity, Relationship, AliasMatch, SourceRecord, Agency, Case
from extensions import db

from graph_engine import (
    build_graph, compute_centrality, find_hidden_bridges,
    find_cross_case_paths, find_investigation_gaps, detect_financial_anomalies,
)

analytics_bp = Blueprint('analytics', __name__)


def _load_graph(agency_id=None, show_all=False):
    entities_query = Entity.query
    if agency_id and not show_all:
        agency = Agency.query.get(agency_id)
        if agency:
            # Filter entities belonging to this agency's cases
            entities_query = entities_query.filter(
                (Entity.case_id.in_(db.session.query(Case.id).filter(Case.station == agency.name))) |
                (Entity.source_record_id.in_(
                    db.session.query(SourceRecord.id).filter(SourceRecord.uploading_agency_id == agency_id)
                ))
            )

    entities = [e.to_dict() for e in entities_query.all()]
    relationships = [r.to_dict() for r in Relationship.query.all()]
    alias_matches = [a.to_dict() for a in AliasMatch.query.filter_by(status='CONFIRMED').all()]
    G, merge_map = build_graph(entities, relationships, alias_matches)
    return G, merge_map, entities, relationships


@analytics_bp.route('/bridges', methods=['GET'])
def hidden_bridges():
    agency_id = request.args.get('agency_id', type=int)
    show_all = request.args.get('show_all', 'false').lower() in ('true', '1')

    G, _, _, _ = _load_graph(agency_id, show_all)
    betweenness, _ = compute_centrality(G)
    bridges = find_hidden_bridges(G, betweenness, top_n=10)
    return jsonify({
        'bridges': bridges,
        'last_checked': datetime.utcnow().isoformat(),
    })


@analytics_bp.route('/cross-case', methods=['GET'])
def cross_case():
    agency_id = request.args.get('agency_id', type=int)
    show_all = request.args.get('show_all', 'false').lower() in ('true', '1')

    G, _, entities, _ = _load_graph(agency_id, show_all)
    paths = find_cross_case_paths(G, max_hops=3)

    # Attach cross-agency labels where applicable
    entity_map = {e['id']: e for e in entities}
    enhanced_paths = []
    for p in paths:
        path_nodes = p.get('path', [])
        stations = set()
        for pitem in path_nodes:
            nid = pitem.get('node_id') if isinstance(pitem, dict) else pitem
            st = entity_map.get(nid, {}).get('station')
            if st:
                stations.add(st)

        is_cross = len(stations) > 1
        p_copy = dict(p)
        p_copy['is_cross_agency'] = is_cross
        p_copy['stations'] = list(stations)
        if is_cross:
            st_list = list(stations)
            p_copy['cross_agency_label'] = f"Cross-agency link — {st_list[0]} <-> {st_list[1]}"
        enhanced_paths.append(p_copy)

    return jsonify({
        'cross_case_connections': enhanced_paths,
        'last_checked': datetime.utcnow().isoformat(),
    })


@analytics_bp.route('/gaps', methods=['GET'])
def investigation_gaps():
    agency_id = request.args.get('agency_id', type=int)
    show_all = request.args.get('show_all', 'false').lower() in ('true', '1')

    G, _, entities, _ = _load_graph(agency_id, show_all)
    entities_by_type = {}
    for e in entities:
        t = e['entity_type']
        if t not in entities_by_type:
            entities_by_type[t] = []
        entities_by_type[t].append(e)
    gaps = find_investigation_gaps(G, entities_by_type)
    return jsonify({
        'gaps': gaps,
        'last_checked': datetime.utcnow().isoformat(),
    })


@analytics_bp.route('/financial', methods=['GET'])
def financial_anomalies():
    agency_id = request.args.get('agency_id', type=int)
    show_all = request.args.get('show_all', 'false').lower() in ('true', '1')

    query = SourceRecord.query.filter_by(source_type='TRANSACTION')
    if agency_id and not show_all:
        query = query.filter_by(uploading_agency_id=agency_id)

    txn_records = query.all()
    transactions = []
    for sr in txn_records:
        parts = {}
        for item in sr.raw_content.split(', '):
            if ': ' in item:
                k, v = item.split(': ', 1)
                parts[k.strip()] = v.strip()
        transactions.append(parts)

    G, _, _, _ = _load_graph(agency_id, show_all)
    anomalies = detect_financial_anomalies(transactions, G)
    return jsonify({
        'anomalies': anomalies,
        'last_checked': datetime.utcnow().isoformat(),
    })


@analytics_bp.route('/summary', methods=['GET'])
def summary():
    agency_id = request.args.get('agency_id', type=int)
    show_all = request.args.get('show_all', 'false').lower() in ('true', '1')

    G, _, entities, relationships = _load_graph(agency_id, show_all)
    betweenness, degree_cent = compute_centrality(G)
    bridges = find_hidden_bridges(G, betweenness, top_n=5)
    gaps = find_investigation_gaps(G, {})
    pending_aliases = AliasMatch.query.filter_by(status='PENDING').count()

    return jsonify({
        'total_entities': len(entities),
        'total_relationships': len(relationships),
        'graph_nodes': len(G.nodes()),
        'graph_edges': len(G.edges()),
        'hidden_bridges': len(bridges),
        'investigation_gaps': len(gaps),
        'pending_aliases': pending_aliases,
        'last_checked': datetime.utcnow().isoformat(),
    })

