"""
AI-IO — Graph Engine
Builds NetworkX graph from MySQL data, runs analytics (centrality,
community detection, path finding), and returns JSON for the frontend.
"""
import networkx as nx
from collections import defaultdict


def build_graph(entities, relationships, alias_matches=None):
    """
    Build a NetworkX graph from entity and relationship records.
    
    Args:
        entities: list of Entity.to_dict() results
        relationships: list of Relationship.to_dict() results
        alias_matches: list of AliasMatch.to_dict() results (only CONFIRMED ones)
    
    Returns:
        (G, merge_map) — the NetworkX graph and the alias merge mapping
    """
    G = nx.Graph()
    
    # Build alias merge map: maps aliased entity IDs to their canonical ID
    merge_map = {}
    if alias_matches:
        for am in alias_matches:
            if am['status'] == 'CONFIRMED':
                # Merge entity_b into entity_a (canonical)
                canonical = am['entity_a_id']
                merged = am['entity_b_id']
                # Handle chains: if canonical is itself merged, follow the chain
                while canonical in merge_map:
                    canonical = merge_map[canonical]
                merge_map[merged] = canonical
    
    def resolve(eid):
        """Resolve an entity ID through the alias merge chain."""
        while eid in merge_map:
            eid = merge_map[eid]
        return eid
    
    # Build entity lookup
    entity_lookup = {}
    for e in entities:
        entity_lookup[e['id']] = e
    
    # Add nodes (merging aliased entities)
    added_nodes = set()
    for e in entities:
        node_id = resolve(e['id'])
        if node_id not in added_nodes:
            added_nodes.add(node_id)
            node_data = entity_lookup.get(node_id, e)
            G.add_node(node_id, **{
                'entity_type': node_data['entity_type'],
                'value': node_data['value'],
                'confidence': node_data.get('confidence'),
                'source_record_id': node_data.get('source_record_id'),
            })
    
    # Add edges
    for r in relationships:
        a = resolve(r['entity_a_id'])
        b = resolve(r['entity_b_id'])
        if a == b:
            continue  # Skip self-loops from merged aliases
        
        # Allow multigraph-like behavior via edge attributes
        if G.has_edge(a, b):
            # Increment edge weight
            G[a][b]['weight'] = G[a][b].get('weight', 1) + 1
            G[a][b]['relationship_ids'].append(r['id'])
            if r['relationship_type'] not in G[a][b]['relationship_types']:
                G[a][b]['relationship_types'].append(r['relationship_type'])
        else:
            G.add_edge(a, b, **{
                'weight': 1,
                'relationship_type': r['relationship_type'],
                'relationship_types': [r['relationship_type']],
                'relationship_ids': [r['id']],
                'source_record_id': r.get('source_record_id'),
            })
    
    return G, merge_map


def compute_centrality(G):
    """Compute betweenness and degree centrality for all nodes."""
    if len(G.nodes) == 0:
        return {}, {}
    
    betweenness = nx.betweenness_centrality(G, weight='weight')
    degree = nx.degree_centrality(G)
    
    return betweenness, degree


def find_hidden_bridges(G, betweenness=None, top_n=5):
    """
    Identify hidden bridge nodes — high betweenness centrality nodes
    that structurally connect otherwise separate communities.
    """
    if betweenness is None:
        betweenness, _ = compute_centrality(G)
    
    if not betweenness:
        return []
    
    # Sort by betweenness
    sorted_nodes = sorted(betweenness.items(), key=lambda x: x[1], reverse=True)
    
    bridges = []
    for node_id, bc_score in sorted_nodes[:top_n]:
        if bc_score < 0.01:
            continue
        
        node_data = G.nodes[node_id]
        
        # Find what this node connects
        neighbors = list(G.neighbors(node_id))
        
        # Simulate removal to find disconnected components
        G_copy = G.copy()
        G_copy.remove_node(node_id)
        
        components_after = list(nx.connected_components(G_copy))
        components_before = list(nx.connected_components(G))
        
        explanation = _generate_bridge_explanation(
            node_data, bc_score, neighbors, 
            len(components_before), len(components_after), G
        )
        
        bridges.append({
            'node_id': node_id,
            'entity_type': node_data.get('entity_type'),
            'value': node_data.get('value'),
            'betweenness_centrality': round(bc_score, 4),
            'degree': G.degree(node_id),
            'components_before_removal': len(components_before),
            'components_after_removal': len(components_after),
            'would_disconnect': len(components_after) > len(components_before),
            'explanation': explanation,
        })
    
    return bridges


def _generate_bridge_explanation(node_data, bc_score, neighbors, comp_before, comp_after, G):
    """Generate plain-language explanation for a bridge node."""
    name = node_data.get('value', 'Unknown')
    entity_type = node_data.get('entity_type', 'entity')
    
    lines = []
    lines.append(f"'{name}' ({entity_type}) has a betweenness centrality score of {bc_score:.4f}, "
                 f"indicating it sits on many shortest paths between other entities in the network.")
    
    if comp_after > comp_before:
        lines.append(f"⚠️ Removing this {entity_type.lower()} would fragment the network from "
                     f"{comp_before} component(s) into {comp_after} separate components — "
                     f"this is a critical structural bridge.")
    
    # Count neighbor types
    neighbor_types = defaultdict(list)
    for n in neighbors:
        ndata = G.nodes.get(n, {})
        neighbor_types[ndata.get('entity_type', 'UNKNOWN')].append(ndata.get('value', '?'))
    
    type_summary = ', '.join(f"{len(v)} {k}(s)" for k, v in neighbor_types.items())
    lines.append(f"Direct connections: {type_summary}.")
    
    return ' '.join(lines)


def compute_priority_score(G, node_id, betweenness, degree_centrality, entities_by_id, relationships_list):
    """
    Composite Investigation Priority Score for a PERSON node.
    Components:
      - Normalized betweenness centrality (0-1)
      - Normalized degree centrality (0-1)
      - Number of distinct CASE entities connected (within 2 hops)
      - Count of distinct source_records supporting relationships
    
    Returns (score, breakdown_items)
    """
    bc = betweenness.get(node_id, 0)
    dc = degree_centrality.get(node_id, 0)
    
    # Cases connected (within 2 hops)
    cases_connected = set()
    try:
        for target, length in nx.single_source_shortest_path_length(G, node_id, cutoff=2).items():
            target_data = G.nodes.get(target, {})
            if target_data.get('entity_type') == 'CASE':
                cases_connected.add(target)
    except nx.NetworkXError:
        pass

    
    case_score = min(len(cases_connected) / 3.0, 1.0)  # Normalize to max ~3 cases
    
    # Distinct source records
    source_records = set()
    for r in relationships_list:
        if r['entity_a_id'] == node_id or r['entity_b_id'] == node_id:
            source_records.add(r['source_record_id'])
    
    source_score = min(len(source_records) / 10.0, 1.0)  # Normalize
    
    # Composite: weighted average
    score = round(
        (bc * 0.30) + (dc * 0.25) + (case_score * 0.25) + (source_score * 0.20),
        4
    )
    
    breakdown = [
        {
            'component': 'Betweenness Centrality',
            'raw_value': round(bc, 4),
            'weight': 0.30,
            'contribution': round(bc * 0.30, 4),
            'explanation': 'How often this entity appears on shortest paths between other entities'
        },
        {
            'component': 'Degree Centrality',
            'raw_value': round(dc, 4),
            'weight': 0.25,
            'contribution': round(dc * 0.25, 4),
            'explanation': f'Connected to {G.degree(node_id)} other entities in the network'
        },
        {
            'component': 'Case Connections',
            'raw_value': len(cases_connected),
            'weight': 0.25,
            'contribution': round(case_score * 0.25, 4),
            'explanation': f'Connected to {len(cases_connected)} distinct case(s) within 2 hops'
        },
        {
            'component': 'Source Evidence Count',
            'raw_value': len(source_records),
            'weight': 0.20,
            'contribution': round(source_score * 0.20, 4),
            'explanation': f'Referenced in {len(source_records)} distinct source record(s)'
        },
    ]
    
    return score, breakdown


def find_cross_case_paths(G, max_hops=3):
    """
    Find entities that connect to different CASE entities within max_hops.
    Returns paths between case nodes via intermediate entities.
    """
    # Find all CASE nodes
    case_nodes = [n for n, d in G.nodes(data=True) if d.get('entity_type') == 'CASE']
    
    if len(case_nodes) < 2:
        return []
    
    cross_case_connections = []
    
    for i, case_a in enumerate(case_nodes):
        for case_b in case_nodes[i+1:]:
            try:
                path = nx.shortest_path(G, case_a, case_b)
                if 2 < len(path) <= max_hops + 2:  # At least one intermediate node
                    path_details = []
                    for node_id in path:
                        node_data = G.nodes[node_id]
                        path_details.append({
                            'node_id': node_id,
                            'entity_type': node_data.get('entity_type'),
                            'value': node_data.get('value'),
                        })
                    
                    cross_case_connections.append({
                        'case_a': G.nodes[case_a].get('value'),
                        'case_b': G.nodes[case_b].get('value'),
                        'path_length': len(path) - 1,
                        'path': path_details,
                        'connecting_entities': [p for p in path_details if p['entity_type'] != 'CASE'],
                    })
            except nx.NetworkXNoPath:
                continue
    
    return cross_case_connections


def find_investigation_gaps(G, entities_by_type):
    """
    Flag entities with high relationship counts but missing key attributes.
    E.g., PHONE with many CALLED rels but no linked PERSON owner.
    """
    gaps = []
    
    for node_id in G.nodes():
        node_data = G.nodes[node_id]
        entity_type = node_data.get('entity_type')
        degree = G.degree(node_id)
        
        if degree < 3:
            continue
        
        # Check for PHONE entities with no connected PERSON
        if entity_type == 'PHONE':
            has_person = False
            for neighbor in G.neighbors(node_id):
                if G.nodes[neighbor].get('entity_type') == 'PERSON':
                    has_person = True
                    break
            
            if not has_person:
                gaps.append({
                    'node_id': node_id,
                    'entity_type': entity_type,
                    'value': node_data.get('value'),
                    'degree': degree,
                    'gap_type': 'NO_OWNER',
                    'description': f"Phone {node_data.get('value')} has {degree} connections but no identified person owner",
                    'priority': degree,  # More connections = more urgent
                })
        
        # Check for ACCOUNT entities with no connected PERSON
        elif entity_type == 'ACCOUNT':
            has_person = False
            for neighbor in G.neighbors(node_id):
                if G.nodes[neighbor].get('entity_type') == 'PERSON':
                    has_person = True
                    break
            
            if not has_person:
                gaps.append({
                    'node_id': node_id,
                    'entity_type': entity_type,
                    'value': node_data.get('value'),
                    'degree': degree,
                    'gap_type': 'NO_OWNER',
                    'description': f"Account {node_data.get('value')} has {degree} transactions but no identified person owner",
                    'priority': degree,
                })
        
        # Check for VEHICLE with no connected PERSON
        elif entity_type == 'VEHICLE':
            has_person = False
            for neighbor in G.neighbors(node_id):
                if G.nodes[neighbor].get('entity_type') == 'PERSON':
                    has_person = True
                    break
            
            if not has_person:
                gaps.append({
                    'node_id': node_id,
                    'entity_type': entity_type,
                    'value': node_data.get('value'),
                    'degree': degree,
                    'gap_type': 'NO_OWNER',
                    'description': f"Vehicle {node_data.get('value')} appears in {degree} connections but has no identified registered owner",
                    'priority': degree,
                })
    
    # Sort by priority (highest connection count first)
    gaps.sort(key=lambda g: g['priority'], reverse=True)
    
    return gaps


def detect_financial_anomalies(transactions, G):
    """
    Stretch feature: detect anomalous transactions and circular payment chains.
    - Flag amounts > mean + 3*std_dev per account
    - Detect circular chains (A→B→C→A) via graph cycles
    """
    import statistics
    
    anomalies = []
    
    # --- Amount anomaly detection ---
    account_amounts = defaultdict(list)
    for txn in transactions:
        from_acc = txn.get('from_account', '')
        amount = float(txn.get('amount', 0))
        account_amounts[from_acc].append({'amount': amount, 'txn': txn})
    
    for acc, entries in account_amounts.items():
        amounts = [e['amount'] for e in entries]
        if len(amounts) < 3:
            continue
        
        mean = statistics.mean(amounts)
        stdev = statistics.stdev(amounts) if len(amounts) > 1 else 0
        threshold = mean + (3 * stdev)
        
        for entry in entries:
            if entry['amount'] > threshold and stdev > 0:
                anomalies.append({
                    'type': 'LARGE_AMOUNT',
                    'account': acc,
                    'amount': entry['amount'],
                    'threshold': round(threshold, 2),
                    'mean': round(mean, 2),
                    'std_dev': round(stdev, 2),
                    'transaction': entry['txn'],
                    'description': (
                        f"Transaction of ₹{entry['amount']:,.0f} from {acc} exceeds "
                        f"the statistical threshold of ₹{threshold:,.0f} "
                        f"(mean ₹{mean:,.0f} + 3×σ ₹{stdev:,.0f})"
                    ),
                })
    
    # --- Circular chain detection ---
    # Build a directed graph of account transfers
    DG = nx.DiGraph()
    for txn in transactions:
        from_acc = txn.get('from_account', '')
        to_acc = txn.get('to_account', '')
        if from_acc and to_acc:
            DG.add_edge(from_acc, to_acc)
    
    try:
        cycles = list(nx.simple_cycles(DG))
        for cycle in cycles:
            if len(cycle) >= 3:
                cycle_str = ' → '.join(cycle + [cycle[0]])
                anomalies.append({
                    'type': 'CIRCULAR_CHAIN',
                    'accounts': cycle,
                    'cycle_display': cycle_str,
                    'description': f"Circular payment chain detected: {cycle_str}",
                })
    except Exception:
        pass
    
    return anomalies
