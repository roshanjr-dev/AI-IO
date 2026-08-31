import { useState, useEffect } from 'react';
import { Shield, Network, Upload, Users, AlertTriangle, Search, BarChart3, FileText } from 'lucide-react';
import GraphView from './components/GraphView';
import Sidebar from './components/Sidebar';
import UploadPanel from './components/UploadPanel';
import AliasPanel from './components/AliasPanel';
import IntelPanel from './components/IntelPanel';
import EvidenceModal from './components/EvidenceModal';
import { fetchSummary } from './api';

const TABS = [
  { id: 'graph', label: 'Network Graph', icon: Network },
  { id: 'upload', label: 'Data Ingestion', icon: Upload },
  { id: 'alias', label: 'Alias Resolution', icon: Users },
  { id: 'intel', label: 'Intelligence', icon: AlertTriangle },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('graph');
  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [evidenceModal, setEvidenceModal] = useState(null);
  const [summary, setSummary] = useState(null);
  const [graphKey, setGraphKey] = useState(0);

  useEffect(() => {
    fetchSummary().then(r => setSummary(r.data)).catch(() => {});
  }, [activeTab, graphKey]);

  const refreshGraph = () => setGraphKey(k => k + 1);

  return (
    <div className="min-h-screen bg-aiio-900 flex flex-col">
      {/* Header */}
      <header className="glass border-b border-indigo-500/20 px-6 py-3 flex items-center justify-between z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center">
            <Shield className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold gradient-text tracking-tight">AI-IO</h1>
            <p className="text-[10px] text-aiio-400 uppercase tracking-widest">AI Investigation Officer</p>
          </div>
        </div>

        {/* Nav Tabs */}
        <nav className="flex gap-1">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all
                ${activeTab === tab.id
                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-aiio-400 hover:text-aiio-200 hover:bg-aiio-800'}`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Stats badges */}
        {summary && (
          <div className="flex gap-3 text-xs">
            <div className="glass-card px-3 py-1.5 flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              <span className="text-aiio-300">{summary.total_entities} entities</span>
            </div>
            <div className="glass-card px-3 py-1.5 flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-aiio-300">{summary.total_relationships} links</span>
            </div>
            {summary.pending_aliases > 0 && (
              <div className="glass-card px-3 py-1.5 flex items-center gap-1.5 border-amber-500/30">
                <AlertTriangle className="w-3 h-3 text-amber-400" />
                <span className="text-amber-300">{summary.pending_aliases} pending</span>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {activeTab === 'graph' && (
          <>
            <div className="flex-1 relative">
              <GraphView
                key={graphKey}
                onNodeClick={setSelectedNode}
                onEdgeClick={setSelectedEdge}
              />
            </div>
            <Sidebar
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              onClose={() => { setSelectedNode(null); setSelectedEdge(null); }}
              onShowEvidence={setEvidenceModal}
            />
          </>
        )}
        {activeTab === 'upload' && <UploadPanel onUploadComplete={refreshGraph} />}
        {activeTab === 'alias' && <AliasPanel onUpdate={refreshGraph} />}
        {activeTab === 'intel' && <IntelPanel onShowEvidence={setEvidenceModal} />}
      </main>

      {/* Evidence Modal */}
      {evidenceModal && (
        <EvidenceModal data={evidenceModal} onClose={() => setEvidenceModal(null)} />
      )}
    </div>
  );
}
