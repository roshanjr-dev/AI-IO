import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { fetchGraph, fetchCaseGraph } from '../api';
import { 
  Loader2, ZoomIn, ZoomOut, Maximize2, Search, Filter, 
  Play, Pause, Download, Layers, ShieldAlert, Sparkles, RefreshCw, Building2
} from 'lucide-react';

// Color Palette for Professional Investigation Case Network
const TYPE_CONFIG = {
  PERSON: { color: '#ef4444', label: 'Person', shape: 'circle', size: 8 },
  PHONE: { color: '#06b6d4', label: 'Phone', shape: 'circle', size: 6 },
  VEHICLE: { color: '#f59e0b', label: 'Vehicle', shape: 'circle', size: 7 },
  LOCATION: { color: '#10b981', label: 'Location', shape: 'circle', size: 6 },
  CASE: { color: '#a855f7', label: 'Case File', shape: 'circle', size: 10 },
  ACCOUNT: { color: '#3b82f6', label: 'Bank Account', shape: 'circle', size: 7 },
  UNKNOWN: { color: '#64748b', label: 'Unknown', shape: 'circle', size: 5 },
};

export default function GraphView({ selectedCase, onNodeClick, onEdgeClick }) {
  const [rawGraphData, setRawGraphData] = useState({ nodes: [], links: [] });
  const [caseInfo, setCaseInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
  const [onlyBridges, setOnlyBridges] = useState(false);
  const [isPhysicsRunning, setIsPhysicsRunning] = useState(true);
  
  const fgRef = useRef();

  useEffect(() => {
    loadGraph();
  }, [selectedCase]);

  const loadGraph = async () => {
    setLoading(true);
    try {
      let res;
      if (selectedCase) {
        res = await fetchCaseGraph(selectedCase.id);
        setCaseInfo(res.data.case);
      } else {
        res = await fetchGraph();
        setCaseInfo(null);
      }
      const data = res.data;
      
      const nodes = data.nodes.map(n => {
        const config = TYPE_CONFIG[n.entity_type] || TYPE_CONFIG.UNKNOWN;
        const isPerson = n.entity_type === 'PERSON';
        return {
          ...n,
          color: n.is_bridge ? '#ff6b35' : config.color,
          baseSize: config.size + Math.min((n.degree || 0) * 0.5, 8),
          // STRICT AUDIT FIX: Only PERSON entities can ever have priority_score or priority_breakdown
          priority_score: isPerson && n.priority_score !== undefined ? n.priority_score : undefined,
          priority_breakdown: isPerson && n.priority_breakdown ? n.priority_breakdown : undefined,
        };
      });

      const links = data.edges.map(e => ({
        ...e,
        color: e.is_cross_agency ? '#f59e0b'
             : e.relationship_type === 'MONEY_TRANSFER' ? '#f59e0b'
             : e.relationship_type === 'CALL_MADE' ? '#06b6d4'
             : e.relationship_type === 'CASE_MEMBER' ? '#a855f7'
             : '#64748b',
      }));

      setRawGraphData({ nodes, links });
    } catch (err) {
      console.error('Failed to load graph:', err);
    }
    setLoading(false);
  };

  // Configure D3 Force parameters: Increased charge repulsion and link distance
  useEffect(() => {
    if (fgRef.current && rawGraphData.nodes.length > 0) {
      const fg = fgRef.current;
      fg.d3Force('charge')?.strength(-350);
      fg.d3Force('link')?.distance(80);
      fg.d3ReheatSimulation();
    }
  }, [rawGraphData]);

  // Connected nodes map for hover/selection highlighting
  const activeFocusNode = hoveredNode || selectedNodeId;

  const connectedNodeIds = useMemo(() => {
    if (!activeFocusNode) return null;
    const set = new Set([activeFocusNode]);
    rawGraphData.links.forEach(link => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
      const targetId = typeof link.target === 'object' ? link.target.id : link.target;
      if (sourceId === activeFocusNode) set.add(targetId);
      if (targetId === activeFocusNode) set.add(sourceId);
    });
    return set;
  }, [activeFocusNode, rawGraphData.links]);

  // Set of node IDs matching search
  const searchMatchNodeIds = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase();
    const set = new Set();
    rawGraphData.nodes.forEach(n => {
      if (
        (n.value && n.value.toLowerCase().includes(q)) ||
        (n.entity_type && n.entity_type.toLowerCase().includes(q)) ||
        (n.merged_aliases && n.merged_aliases.some(a => a.toLowerCase().includes(q)))
      ) {
        set.add(n.id);
      }
    });
    return set;
  }, [searchQuery, rawGraphData.nodes]);

  // Filtered matching node IDs for type filtering / bridge filtering
  const typeMatchNodeIds = useMemo(() => {
    if (selectedTypeFilter === 'ALL' && !onlyBridges) return null;
    const set = new Set();
    rawGraphData.nodes.forEach(n => {
      let match = true;
      if (selectedTypeFilter !== 'ALL' && n.entity_type !== selectedTypeFilter) match = false;
      if (onlyBridges && !n.is_bridge) match = false;
      if (match) set.add(n.id);
    });
    return set;
  }, [selectedTypeFilter, onlyBridges, rawGraphData.nodes]);

  // Click Handler
  const handleNodeClick = useCallback((node) => {
    setSelectedNodeId(node.id);
    if (onNodeClick) onNodeClick(node);
    if (fgRef.current) {
      fgRef.current.centerAt(node.x, node.y, 500);
    }
  }, [onNodeClick]);

  const handleLinkClick = useCallback((link) => {
    if (onEdgeClick) onEdgeClick(link);
  }, [onEdgeClick]);

  // Node Canvas Rendering with LOD (Level of Detail) & Dimming
  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const size = node.baseSize || 7;
    const isHovered = hoveredNode === node.id;
    const isSelected = selectedNodeId === node.id;
    const isConnectedToFocused = connectedNodeIds ? connectedNodeIds.has(node.id) : true;
    const isSearchMatch = searchMatchNodeIds ? searchMatchNodeIds.has(node.id) : false;
    const isTypeMatch = typeMatchNodeIds ? typeMatchNodeIds.has(node.id) : true;

    // Determine Opacity (Dimming fix for Bug #2)
    let alpha = 1.0;
    if (typeMatchNodeIds && !isTypeMatch && !isHovered && !isSelected) {
      alpha = 0.15; // Dim non-matching nodes to 15% opacity while keeping them in graph!
    } else if (connectedNodeIds && !isConnectedToFocused && !isSearchMatch && !isSelected) {
      alpha = 0.20;
    }
    ctx.globalAlpha = alpha;

    const x = node.x;
    const y = node.y;

    if (x === undefined || y === undefined) return;

    // 1. Draw Reticle / Ring for Bridge or Search Match
    if (node.is_bridge && isTypeMatch) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, size + 5, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(255, 107, 53, 0.2)';
      ctx.fill();
      ctx.strokeStyle = '#ff6b35';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.restore();
    } else if (node.entity_type === 'PERSON' && node.priority_score !== undefined && node.priority_score > 40) {
      // STRICT FIX: Only PERSON nodes get high-priority red aura
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, size + 4, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    if (isSearchMatch) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, size + 7, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Draw Node Circle Dot
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, isHovered || isSelected ? size + 2 : size, 0, 2 * Math.PI);
    ctx.fillStyle = node.color;
    ctx.fill();
    ctx.strokeStyle = isHovered || isSelected || isSearchMatch ? '#ffffff' : 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = isHovered || isSelected ? 2.5 : 1;
    ctx.stroke();
    ctx.restore();

    // 3. Level of Detail (LOD) Label Decision (Fix for Readability Redesign #4)
    // - Default view: ONLY dots (no text labels!)
    // - On hover/click/select/search or zoom past threshold (globalScale >= 2.2): show labels!
    const isNeighborOfSelected = connectedNodeIds ? connectedNodeIds.has(node.id) : false;
    const shouldShowLabel = isHovered || isSelected || isNeighborOfSelected || isSearchMatch || (globalScale >= 2.2);

    if (shouldShowLabel) {
      // Draw Icon inside node if zoomed in or focused
      if (globalScale > 1.2 || isHovered || isSelected) {
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const iconFontSize = Math.max(size * 0.9, 4);
        ctx.font = `bold ${iconFontSize}px sans-serif`;

        let symbol = '•';
        if (node.entity_type === 'PERSON') symbol = '👤';
        else if (node.entity_type === 'PHONE') symbol = '📱';
        else if (node.entity_type === 'VEHICLE') symbol = '🚘';
        else if (node.entity_type === 'LOCATION') symbol = '📍';
        else if (node.entity_type === 'CASE') symbol = '📁';
        else if (node.entity_type === 'ACCOUNT') symbol = '💳';

        ctx.fillText(symbol, x, y);
        ctx.restore();
      }

      // Draw Pill Label
      const label = node.value || '';
      const truncLabel = label.length > 22 ? label.slice(0, 20) + '…' : label;
      const fontSize = Math.max(11 / globalScale, 3);
      
      ctx.save();
      ctx.font = `${isHovered || isSelected ? 'bold' : 'normal'} ${fontSize}px Inter, system-ui, sans-serif`;
      const textWidth = ctx.measureText(truncLabel).width;
      const paddingX = 6 / globalScale;
      const paddingY = 3 / globalScale;
      const labelY = y + size + fontSize + 2;

      ctx.beginPath();
      ctx.fillStyle = isHovered || isSelected ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.85)';
      ctx.rect(
        x - textWidth / 2 - paddingX,
        labelY - fontSize / 2 - paddingY,
        textWidth + paddingX * 2,
        fontSize + paddingY * 2
      );
      ctx.fill();
      ctx.strokeStyle = isHovered || isSelected ? node.color : 'rgba(99, 102, 241, 0.3)';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHovered || isSelected ? '#ffffff' : '#e2e8f0';
      ctx.fillText(truncLabel, x, labelY);

      // STRICT BUG 1 FIX: Score ONLY rendered for PERSON entity type
      if (node.entity_type === 'PERSON' && node.priority_score !== undefined && node.priority_score !== null) {
        const scoreText = `Score: ${node.priority_score}`;
        const scoreY = labelY + fontSize + paddingY * 2 + 2;
        const scoreColor = node.priority_score > 50 ? '#ef4444' : node.priority_score > 25 ? '#f59e0b' : '#10b981';
        
        ctx.fillStyle = scoreColor;
        ctx.font = `bold ${fontSize * 0.85}px sans-serif`;
        ctx.fillText(scoreText, x, scoreY);
      }

      ctx.restore();
    }

    ctx.globalAlpha = 1.0;
  }, [hoveredNode, selectedNodeId, connectedNodeIds, searchMatchNodeIds, typeMatchNodeIds]);

  // Edge Canvas Rendering (Fix for Bug #3 - Visibly Rendered Edges)
  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const sx = typeof link.source === 'object' ? link.source.x : null;
    const sy = typeof link.source === 'object' ? link.source.y : null;
    const tx = typeof link.target === 'object' ? link.target.x : null;
    const ty = typeof link.target === 'object' ? link.target.y : null;

    if (sx == null || sy == null || tx == null || ty == null) return;

    const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
    const targetId = typeof link.target === 'object' ? link.target.id : link.target;

    const isConnectedToFocus = activeFocusNode ? (sourceId === activeFocusNode || targetId === activeFocusNode) : false;
    const isSourceMatch = typeMatchNodeIds ? typeMatchNodeIds.has(sourceId) : true;
    const isTargetMatch = typeMatchNodeIds ? typeMatchNodeIds.has(targetId) : true;

    // Edge Opacity: If filtering by type, edges touching matching nodes stay bright (0.85), others dim (0.08)
    let edgeAlpha = 0.65;
    if (typeMatchNodeIds) {
      edgeAlpha = (isSourceMatch || isTargetMatch) ? 0.85 : 0.08;
    } else if (activeFocusNode) {
      edgeAlpha = isConnectedToFocus ? 1.0 : 0.12;
    }

    ctx.save();
    ctx.globalAlpha = edgeAlpha;

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    
    // Vibrant Contrast Stroke Colors
    ctx.strokeStyle = isConnectedToFocus ? '#818cf8'
                    : link.is_cross_agency ? '#f59e0b'
                    : link.relationship_type === 'MONEY_TRANSFER' ? '#f59e0b'
                    : link.relationship_type === 'CALL_MADE' ? '#06b6d4'
                    : '#94a3b8'; // Crisp slate gray for contrast against dark bg!

    ctx.lineWidth = isConnectedToFocus ? 2.5 : link.is_cross_agency ? 2.2 : 1.5;

    if (link.is_cross_agency) {
      ctx.setLineDash([6, 4]);
    } else if (link.relationship_type === 'MONEY_TRANSFER') {
      ctx.setLineDash([4, 4]);
    }

    ctx.stroke();

    // Render Edge Label when zoomed in or active
    if (link.is_cross_agency || globalScale > 1.8 || isConnectedToFocus) {
      const relText = link.cross_agency_label || link.relationship_type || '';
      if (relText) {
        const midX = (sx + tx) / 2;
        const midY = (sy + ty) / 2;
        const fontSize = Math.max(9 / globalScale, 2.5);

        ctx.font = `${link.is_cross_agency ? 'bold' : 'normal'} ${fontSize}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = link.is_cross_agency ? '#f59e0b' : '#cbd5e1';
        ctx.fillText(relText, midX, midY);
      }
    }

    ctx.restore();
  }, [activeFocusNode, typeMatchNodeIds]);

  const exportSnapshot = () => {
    if (fgRef.current) {
      const canvas = document.querySelector('canvas');
      if (canvas) {
        const image = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `AI_IO_Case_Graph_${new Date().toISOString().slice(0, 10)}.png`;
        link.href = image;
        link.click();
      }
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-aiio-900">
        <div className="text-center">
          <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mx-auto mb-3" />
          <p className="text-aiio-300 text-sm font-medium">
            {selectedCase ? `Loading scoped network graph for ${selectedCase.fir_number}...` : 'Constructing Investigation Knowledge Graph...'}
          </p>
        </div>
      </div>
    );
  }

  const hoveredNodeObj = rawGraphData.nodes.find(n => n.id === hoveredNode);

  return (
    <div className="relative w-full h-full bg-[#0a0e1a] overflow-hidden flex flex-col">
      {/* HUD Top Control Toolbar */}
      <div className="absolute top-4 left-4 right-4 z-40 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        
        {/* Left Side: Search & Entity Filters */}
        <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
          {caseInfo && (
            <div className="glass-card px-3 py-1.5 flex items-center gap-2 border-indigo-500/40 text-xs">
              <Building2 className="w-4 h-4 text-indigo-400" />
              <span className="font-bold text-white">Scoped Case: {caseInfo.fir_number}</span>
              <span className="text-aiio-400">({caseInfo.station})</span>
            </div>
          )}

          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-aiio-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search case entity, phone, plate..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-aiio-900/90 backdrop-blur-md border border-indigo-500/20 text-xs text-white pl-9 pr-8 py-2 rounded-lg focus:outline-none focus:border-indigo-500 w-64 shadow-lg placeholder:text-aiio-500"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-xs text-aiio-400 hover:text-white"
              >
                ✕
              </button>
            )}
          </div>

          {/* Entity Type Filter Badges (Dimming Mode) */}
          <div className="glass-card px-2 py-1 flex items-center gap-1">
            <button
              onClick={() => setSelectedTypeFilter('ALL')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                selectedTypeFilter === 'ALL' && !onlyBridges
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-aiio-400 hover:bg-aiio-800 hover:text-white'
              }`}
            >
              All ({rawGraphData.nodes.length})
            </button>

            {Object.entries(TYPE_CONFIG)
              .filter(([k]) => k !== 'UNKNOWN')
              .map(([type, config]) => {
                const count = rawGraphData.nodes.filter(n => n.entity_type === type).length;
                if (count === 0) return null;
                const isSelected = selectedTypeFilter === type;
                return (
                  <button
                    key={type}
                    onClick={() => {
                      setSelectedTypeFilter(isSelected ? 'ALL' : type);
                      setOnlyBridges(false);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all"
                    style={{
                      backgroundColor: isSelected ? `${config.color}33` : 'transparent',
                      color: isSelected ? config.color : '#94a3b8',
                      border: isSelected ? `1px solid ${config.color}` : '1px solid transparent',
                    }}
                  >
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: config.color }} />
                    <span>{config.label}</span>
                    <span className="text-[10px] opacity-70">({count})</span>
                  </button>
                );
              })}

            {/* Bridges Filter */}
            <button
              onClick={() => {
                setOnlyBridges(!onlyBridges);
                setSelectedTypeFilter('ALL');
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                onlyBridges
                  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/50 bridge-pulse'
                  : 'text-aiio-400 hover:bg-aiio-800'
              }`}
            >
              <Sparkles className="w-3 h-3 text-orange-400" />
              Bridges ({rawGraphData.nodes.filter(n => n.is_bridge).length})
            </button>
          </div>
        </div>

        {/* Right Side: Layout & Control Actions */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            onClick={() => {
              if (fgRef.current) {
                if (isPhysicsRunning) fgRef.current.pauseAnimation();
                else fgRef.current.resumeAnimation();
                setIsPhysicsRunning(!isPhysicsRunning);
              }
            }}
            title={isPhysicsRunning ? "Pause Physics" : "Resume Physics"}
            className="glass-card p-2 text-aiio-300 hover:text-white hover:border-indigo-500/40"
          >
            {isPhysicsRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-emerald-400" />}
          </button>

          <button
            onClick={exportSnapshot}
            title="Export Case Graph Snapshot PNG"
            className="glass-card p-2 text-aiio-300 hover:text-white hover:border-indigo-500/40"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Force Graph Canvas */}
      <div className="w-full h-full flex-1">
        <ForceGraph2D
          ref={fgRef}
          graphData={rawGraphData}
          nodeCanvasObject={nodeCanvasObject}
          linkCanvasObjectMode={() => 'replace'}
          linkCanvasObject={linkCanvasObject}
          onNodeClick={handleNodeClick}
          onLinkClick={handleLinkClick}
          onNodeHover={(node) => setHoveredNode(node?.id || null)}
          backgroundColor="#0a0e1a"
          nodeRelSize={6}
          linkDirectionalParticles={1}
          linkDirectionalParticleWidth={2}
          linkDirectionalParticleSpeed={0.005}
          d3AlphaDecay={0.02}
          d3VelocityDecay={0.3}
          warmupTicks={60}
          cooldownTicks={150}
        />
      </div>

      {/* Hover Node Inline Breakdown Tooltip - STRICT PERSON FIX */}
      {hoveredNodeObj && hoveredNodeObj.entity_type === 'PERSON' && hoveredNodeObj.priority_breakdown && (
        <div className="absolute top-20 right-4 z-40 glass-card p-3 max-w-xs text-xs space-y-1 border-amber-500/40 shadow-xl pointer-events-auto">
          <div className="flex items-center justify-between font-bold text-amber-400">
            <span>Score Breakdown: {hoveredNodeObj.value}</span>
            <span className="font-mono text-sm">{hoveredNodeObj.priority_score} / 100</span>
          </div>
          <p className="text-[11px] text-aiio-300 font-mono">
            {hoveredNodeObj.priority_breakdown.join(' • ')}
          </p>
        </div>
      )}

      {/* Floating Bottom Left Legend */}
      <div className="absolute bottom-4 left-4 z-40 glass-card p-3 max-w-sm pointer-events-auto">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] uppercase font-bold tracking-wider text-aiio-400 flex items-center gap-1">
            <Layers className="w-3 h-3 text-indigo-400" /> Case Legend
          </span>
          <span className="text-[10px] text-aiio-500">
            {rawGraphData.nodes.length} entities · {rawGraphData.links.length} relationships
          </span>
        </div>
        
        <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 text-[11px]">
          {Object.entries(TYPE_CONFIG).filter(([k]) => k !== 'UNKNOWN').map(([type, config]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: config.color }} />
              <span className="text-aiio-300">{config.label}</span>
            </div>
          ))}
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-[#ff6b35] bridge-pulse" />
            <span className="text-orange-300 font-semibold">Cross-Bridge</span>
          </div>
        </div>
      </div>

      {/* Floating Zoom Navigation Controls */}
      <div className="absolute bottom-4 right-4 z-40 flex flex-col gap-2 pointer-events-auto">
        <button
          onClick={() => fgRef.current?.zoom(fgRef.current.zoom() * 1.4, 300)}
          className="glass-card p-2.5 text-aiio-300 hover:text-white hover:bg-indigo-600/30"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => fgRef.current?.zoom(fgRef.current.zoom() / 1.4, 300)}
          className="glass-card p-2.5 text-aiio-300 hover:text-white hover:bg-indigo-600/30"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => fgRef.current?.zoomToFit(400, 40)}
          className="glass-card p-2.5 text-aiio-300 hover:text-white hover:bg-indigo-600/30"
          title="Fit Network to View"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          onClick={loadGraph}
          className="glass-card p-2.5 text-aiio-300 hover:text-white hover:bg-indigo-600/30"
          title="Refresh Graph Data"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Search match notification */}
      {searchQuery && searchMatchNodeIds && (
        <div className="absolute bottom-16 left-4 z-40 glass-card px-3 py-1.5 text-xs text-amber-300 border-amber-500/30 flex items-center gap-2">
          <span>Found {searchMatchNodeIds.size} matching entities</span>
        </div>
      )}
    </div>
  );
}


