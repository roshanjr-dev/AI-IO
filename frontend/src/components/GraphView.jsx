import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { fetchGraph } from '../api';
import { 
  Loader2, ZoomIn, ZoomOut, Maximize2, Search, Filter, 
  Play, Pause, Download, Layers, ShieldAlert, Sparkles, RefreshCw
} from 'lucide-react';

// Color Palette for Professional Investigation Case Network
const TYPE_CONFIG = {
  PERSON: { color: '#ef4444', label: 'Person', shape: 'hexagon', size: 9 },
  PHONE: { color: '#06b6d4', label: 'Phone', shape: 'capsule', size: 7 },
  VEHICLE: { color: '#f59e0b', label: 'Vehicle', shape: 'shield', size: 8 },
  LOCATION: { color: '#10b981', label: 'Location', shape: 'diamond', size: 7 },
  CASE: { color: '#a855f7', label: 'Case File', shape: 'folder', size: 11 },
  ACCOUNT: { color: '#3b82f6', label: 'Bank Account', shape: 'card', size: 8 },
  UNKNOWN: { color: '#64748b', label: 'Unknown', shape: 'circle', size: 6 },
};

export default function GraphView({ onNodeClick, onEdgeClick }) {
  const [rawGraphData, setRawGraphData] = useState({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
  const [onlyBridges, setOnlyBridges] = useState(false);
  const [minPriority, setMinPriority] = useState(0);
  const [layoutMode, setLayoutMode] = useState('force'); // 'force' | 'radial' | 'case_cluster'
  const [isPhysicsRunning, setIsPhysicsRunning] = useState(true);
  
  const fgRef = useRef();

  useEffect(() => {
    loadGraph();
  }, []);

  const loadGraph = async () => {
    setLoading(true);
    try {
      const res = await fetchGraph();
      const data = res.data;
      
      const nodes = data.nodes.map(n => {
        const config = TYPE_CONFIG[n.entity_type] || TYPE_CONFIG.UNKNOWN;
        return {
          ...n,
          color: n.is_bridge ? '#ff6b35' : config.color,
          baseSize: config.size + Math.min(n.degree * 0.6, 10),
          shape: config.shape,
        };
      });

      const links = data.edges.map(e => ({
        ...e,
        color: e.relationship_type === 'MONEY_TRANSFER' ? 'rgba(245, 158, 11, 0.6)'
             : e.relationship_type === 'CALL_MADE' ? 'rgba(6, 182, 212, 0.5)'
             : e.relationship_type === 'CASE_MEMBER' ? 'rgba(168, 85, 247, 0.6)'
             : 'rgba(100, 116, 139, 0.35)',
      }));

      setRawGraphData({ nodes, links });
    } catch (err) {
      console.error('Failed to load graph:', err);
    }
    setLoading(false);
  };

  // Connected nodes map for hover highlighting
  const connectedNodeIds = useMemo(() => {
    if (!hoveredNode) return null;
    const set = new Set([hoveredNode]);
    rawGraphData.links.forEach(link => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
      const targetId = typeof link.target === 'object' ? link.target.id : link.target;
      if (sourceId === hoveredNode) set.add(targetId);
      if (targetId === hoveredNode) set.add(sourceId);
    });
    return set;
  }, [hoveredNode, rawGraphData.links]);

  const connectedLinkIds = useMemo(() => {
    if (!hoveredNode) return null;
    const set = new Set();
    rawGraphData.links.forEach((link, idx) => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
      const targetId = typeof link.target === 'object' ? link.target.id : link.target;
      if (sourceId === hoveredNode || targetId === hoveredNode) {
        set.add(idx);
      }
    });
    return set;
  }, [hoveredNode, rawGraphData.links]);

  // Filtered nodes and edges
  const filteredData = useMemo(() => {
    let nodes = rawGraphData.nodes;

    if (selectedTypeFilter !== 'ALL') {
      nodes = nodes.filter(n => n.entity_type === selectedTypeFilter);
    }

    if (onlyBridges) {
      nodes = nodes.filter(n => n.is_bridge);
    }

    if (minPriority > 0) {
      nodes = nodes.filter(n => (n.priority_score || 0) >= minPriority);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      nodes = nodes.filter(n => 
        (n.value && n.value.toLowerCase().includes(q)) ||
        (n.entity_type && n.entity_type.toLowerCase().includes(q)) ||
        (n.merged_aliases && n.merged_aliases.some(a => a.toLowerCase().includes(q)))
      );
    }

    const nodeSet = new Set(nodes.map(n => n.id));
    const links = rawGraphData.links.filter(l => {
      const s = typeof l.source === 'object' ? l.source.id : l.source;
      const t = typeof l.target === 'object' ? l.target.id : l.target;
      return nodeSet.has(s) && nodeSet.has(t);
    });

    return { nodes, links };
  }, [rawGraphData, selectedTypeFilter, onlyBridges, minPriority, searchQuery]);

  // Apply Layout Modes
  useEffect(() => {
    if (!fgRef.current || !rawGraphData.nodes.length) return;

    if (layoutMode === 'radial') {
      // Position high priority nodes at center, others radiating out
      const centerNode = rawGraphData.nodes.find(n => n.is_bridge) || rawGraphData.nodes[0];
      const sorted = [...rawGraphData.nodes].sort((a, b) => (b.priority_score || 0) - (a.priority_score || 0));
      
      sorted.forEach((n, index) => {
        if (index === 0) {
          n.fx = 0;
          n.fy = 0;
        } else {
          const ring = Math.floor(Math.sqrt(index));
          const ringCount = ring * 6;
          const angle = (index % ringCount) * (2 * Math.PI / ringCount);
          const radius = ring * 120;
          n.fx = radius * Math.cos(angle);
          n.fy = radius * Math.sin(angle);
        }
      });
      fgRef.current.d3ReheatSimulation();
    } else if (layoutMode === 'case_cluster') {
      // Position Case nodes at cluster centers
      const caseNodes = rawGraphData.nodes.filter(n => n.entity_type === 'CASE');
      const nonCaseNodes = rawGraphData.nodes.filter(n => n.entity_type !== 'CASE');

      caseNodes.forEach((cn, idx) => {
        const angle = (idx / Math.max(1, caseNodes.length)) * 2 * Math.PI;
        const radius = 250;
        cn.fx = radius * Math.cos(angle);
        cn.fy = radius * Math.sin(angle);
      });

      nonCaseNodes.forEach((n, idx) => {
        n.fx = undefined;
        n.fy = undefined;
      });
      fgRef.current.d3ReheatSimulation();
    } else {
      // Force mode: release fixed positions
      rawGraphData.nodes.forEach(n => {
        n.fx = undefined;
        n.fy = undefined;
      });
      fgRef.current.d3ReheatSimulation();
    }
  }, [layoutMode, rawGraphData]);

  // Execute Zoom to Search Target
  const handleSearchFocus = (nodeId) => {
    const node = filteredData.nodes.find(n => n.id === nodeId);
    if (node && fgRef.current) {
      fgRef.current.centerAt(node.x, node.y, 800);
      fgRef.current.zoom(3.5, 800);
      onNodeClick(node);
    }
  };

  const handleNodeClick = useCallback((node) => {
    onNodeClick(node);
    if (fgRef.current) {
      fgRef.current.centerAt(node.x, node.y, 500);
      fgRef.current.zoom(3, 500);
    }
  }, [onNodeClick]);

  const handleLinkClick = useCallback((link) => {
    onEdgeClick(link);
  }, [onEdgeClick]);

  // High quality custom canvas node drawing
  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const size = node.baseSize || 7;
    const isHovered = hoveredNode === node.id;
    const isConnected = connectedNodeIds ? connectedNodeIds.has(node.id) : true;
    const isSearchMatch = searchQuery && node.value?.toLowerCase().includes(searchQuery.toLowerCase());
    
    // Dimming effect if hovering over another node
    const alpha = isConnected || isHovered ? 1.0 : 0.15;
    ctx.globalAlpha = alpha;

    const x = node.x;
    const y = node.y;

    // 1. Draw Outer Aura / Reticle for High Risk or Bridge Nodes
    if (node.is_bridge) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, size + 6, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(255, 107, 53, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#ff6b35';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.restore();
    } else if (node.priority_score && node.priority_score > 0.4) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, size + 5, 0, 2 * Math.PI);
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
      ctx.arc(x, y, size + 8, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Draw Node Geometric Shape
    ctx.save();
    ctx.beginPath();

    if (node.shape === 'hexagon') {
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3;
        const hx = x + size * Math.cos(angle);
        const hy = y + size * Math.sin(angle);
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
    } else if (node.shape === 'folder') {
      ctx.rect(x - size, y - size * 0.7, size * 2, size * 1.4);
    } else if (node.shape === 'shield') {
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size, y - size * 0.4);
      ctx.lineTo(x + size, y + size * 0.4);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size, y + size * 0.4);
      ctx.lineTo(x - size, y - size * 0.4);
      ctx.closePath();
    } else if (node.shape === 'diamond') {
      ctx.moveTo(x, y - size * 1.2);
      ctx.lineTo(x + size * 1.2, y);
      ctx.lineTo(x, y + size * 1.2);
      ctx.lineTo(x - size * 1.2, y);
      ctx.closePath();
    } else if (node.shape === 'card') {
      ctx.rect(x - size * 1.1, y - size * 0.7, size * 2.2, size * 1.4);
    } else {
      ctx.arc(x, y, size, 0, 2 * Math.PI);
    }

    ctx.fillStyle = node.color;
    ctx.fill();

    ctx.strokeStyle = isHovered || isSearchMatch ? '#ffffff' : 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = isHovered ? 2.5 : 1;
    ctx.stroke();
    ctx.restore();

    // 3. Draw Type Icon Graphics on Node Canvas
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

    // 4. Pill Label (Render when scale > 1.1 or hovered / bridge)
    if (globalScale > 1.1 || isHovered || node.is_bridge || isSearchMatch) {
      const label = node.value || '';
      const truncLabel = label.length > 22 ? label.slice(0, 20) + '…' : label;
      const fontSize = Math.max(11 / globalScale, 3);
      
      ctx.save();
      ctx.font = `${isHovered ? 'bold' : 'normal'} ${fontSize}px Inter, system-ui, sans-serif`;
      const textWidth = ctx.measureText(truncLabel).width;
      const paddingX = 6 / globalScale;
      const paddingY = 3 / globalScale;
      const labelY = y + size + fontSize + 2;

      // Label background pill
      ctx.beginPath();
      ctx.fillStyle = isHovered ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.85)';
      ctx.rect(
        x - textWidth / 2 - paddingX,
        labelY - fontSize / 2 - paddingY,
        textWidth + paddingX * 2,
        fontSize + paddingY * 2
      );
      ctx.fill();
      ctx.strokeStyle = isHovered ? node.color : 'rgba(99, 102, 241, 0.3)';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Label Text
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHovered ? '#ffffff' : '#e2e8f0';
      ctx.fillText(truncLabel, x, labelY);

      // Priority Badge pill if Person
      if (node.entity_type === 'PERSON' && node.priority_score !== undefined) {
        const scoreText = `★ ${(node.priority_score * 100).toFixed(0)}%`;
        const scoreY = labelY + fontSize + paddingY * 2 + 2;
        const scoreColor = node.priority_score > 0.5 ? '#ef4444' : node.priority_score > 0.25 ? '#f59e0b' : '#10b981';
        
        ctx.fillStyle = scoreColor;
        ctx.font = `bold ${fontSize * 0.85}px sans-serif`;
        ctx.fillText(scoreText, x, scoreY);
      }

      ctx.restore();
    }

    ctx.globalAlpha = 1.0;
  }, [hoveredNode, connectedNodeIds, searchQuery]);

  // Custom Edge Canvas Object
  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const isConnected = connectedLinkIds ? connectedLinkIds.has(rawGraphData.links.indexOf(link)) : true;
    const weight = link.weight || 1;

    ctx.save();
    ctx.globalAlpha = isConnected ? 1.0 : 0.1;

    ctx.beginPath();
    ctx.moveTo(link.source.x, link.source.y);
    ctx.lineTo(link.target.x, link.target.y);
    
    ctx.strokeStyle = isConnected && hoveredNode ? '#818cf8' : link.color;
    ctx.lineWidth = Math.min(0.8 + weight * 0.4, 4);

    if (link.relationship_type === 'MONEY_TRANSFER') {
      ctx.setLineDash([4, 4]);
    }

    ctx.stroke();

    // Render Edge Label when zoomed in
    if (globalScale > 1.8 || (hoveredNode && isConnected)) {
      const relText = link.relationship_type || '';
      if (relText) {
        const midX = (link.source.x + link.target.x) / 2;
        const midY = (link.source.y + link.target.y) / 2;
        const fontSize = Math.max(9 / globalScale, 2.5);

        ctx.font = `${fontSize}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
        ctx.fillText(relText, midX, midY);
      }
    }

    ctx.restore();
  }, [hoveredNode, connectedLinkIds, rawGraphData.links]);

  // Export Snapshot PNG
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
          <p className="text-aiio-300 text-sm font-medium">Constructing Investigation Knowledge Graph...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-[#0a0e1a] overflow-hidden flex flex-col">
      {/* HUD Top Control Toolbar */}
      <div className="absolute top-4 left-4 right-4 z-40 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        
        {/* Left Side: Search & Entity Filters */}
        <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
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

          {/* Entity Type Filter Badges */}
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
          {/* Layout Mode Selector */}
          <div className="glass-card px-2 py-1 flex items-center gap-1">
            <span className="text-[10px] text-aiio-400 uppercase font-semibold px-2">Layout:</span>
            <button
              onClick={() => setLayoutMode('force')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                layoutMode === 'force' ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40' : 'text-aiio-400 hover:text-white'
              }`}
            >
              Organic
            </button>
            <button
              onClick={() => setLayoutMode('radial')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                layoutMode === 'radial' ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40' : 'text-aiio-400 hover:text-white'
              }`}
            >
              Target Radial
            </button>
            <button
              onClick={() => setLayoutMode('case_cluster')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                layoutMode === 'case_cluster' ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40' : 'text-aiio-400 hover:text-white'
              }`}
            >
              Case Grid
            </button>
          </div>

          {/* Action Buttons */}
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
          graphData={filteredData}
          nodeCanvasObject={nodeCanvasObject}
          linkCanvasObjectMode={() => 'replace'}
          linkCanvasObject={linkCanvasObject}
          onNodeClick={handleNodeClick}
          onLinkClick={handleLinkClick}
          onNodeHover={(node) => setHoveredNode(node?.id || null)}
          backgroundColor="#0a0e1a"
          nodeRelSize={7}
          linkDirectionalParticles={2}
          linkDirectionalParticleWidth={2}
          linkDirectionalParticleSpeed={0.006}
          d3AlphaDecay={0.015}
          d3VelocityDecay={0.25}
          warmupTicks={80}
          cooldownTicks={200}
        />
      </div>

      {/* Floating Bottom Left Legend */}
      <div className="absolute bottom-4 left-4 z-40 glass-card p-3 max-w-sm pointer-events-auto">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] uppercase font-bold tracking-wider text-aiio-400 flex items-center gap-1">
            <Layers className="w-3 h-3 text-indigo-400" /> Case Legend
          </span>
          <span className="text-[10px] text-aiio-500">
            {filteredData.nodes.length} entities · {filteredData.links.length} relationships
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
      {searchQuery && (
        <div className="absolute bottom-16 left-4 z-40 glass-card px-3 py-1.5 text-xs text-amber-300 border-amber-500/30 flex items-center gap-2">
          <span>Found {filteredData.nodes.length} matching entities</span>
          {filteredData.nodes.length > 0 && (
            <button 
              onClick={() => handleSearchFocus(filteredData.nodes[0].id)}
              className="text-[10px] underline font-bold hover:text-white"
            >
              Focus First
            </button>
          )}
        </div>
      )}
    </div>
  );
}
